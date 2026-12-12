"""Roda o ETL inteiro (run_all) com a internet SUBSTITUÍDA por respostas falsas.

Prova que a "cola" funciona (pastas, escrita de CSV e JSON, validação, mesclagem,
rodar duas vezes sem duplicar). NÃO prova que as fontes reais respondem assim.
"""
import json
from datetime import datetime, timedelta, timezone

import pandas as pd
import pytest

from etl import clima_pontos, config, enso, malha_estados, run_all, vento_grade
from tests.conftest import item_fake
from tests.test_malha_e_resumo import _geojson_fake


def _horas_72h_a_partir_de_hoje():
    base = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
    return [(base + timedelta(hours=i)).strftime("%Y-%m-%dT%H:%M") for i in range(72)]


def _ascii_noaa(meses=60):
    linhas = ["YR MON NINO1+2 ANOM NINO3 ANOM NINO4 ANOM NINO3.4 ANOM"]
    for i in range(meses):
        ano, mes = 2022 + i // 12, i % 12 + 1
        anom = round(-1.0 + i * 0.05, 2)
        linhas.append(f"{ano} {mes:2d} 24.00 0.10 25.00 0.20 28.00 0.30 {27.0 + anom:.2f} {anom:.2f}")
    return "\n".join(linhas) + "\n"


@pytest.fixture
def ambiente(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "DATA_RAW", tmp_path / "raw")
    monkeypatch.setattr(config, "DATA_CLEAN", tmp_path / "clean")
    monkeypatch.setattr(config, "WEB_DATA", tmp_path / "web")
    horas = _horas_72h_a_partir_de_hoje()

    def falso_json(url, params=None, **kw):
        if url == config.URL_IBGE_MALHA:
            return _geojson_fake()
        lats = [float(x) for x in str(params["latitude"]).split(",")]
        lons = [float(x) for x in str(params["longitude"]).split(",")]
        altura = config.ALTURA_VENTO_M
        resposta = [item_fake(la, lo, horas, altura, vel=6.0, direcao=90.0, chuva=0.2) for la, lo in zip(lats, lons)]
        if "temperature_2m" not in params["hourly"]:
            for item in resposta:   # a chamada da grade não pede as variáveis extras
                for k in ("temperature_2m", "cloud_cover", "shortwave_radiation"):
                    item["hourly"].pop(k)
        return resposta

    monkeypatch.setattr(clima_pontos, "obter_json", falso_json)
    monkeypatch.setattr(vento_grade, "obter_json", falso_json)
    monkeypatch.setattr(malha_estados, "obter_json", falso_json)
    monkeypatch.setattr(enso, "obter_texto", lambda url, **kw: _ascii_noaa())
    return tmp_path


def test_run_all_gera_todos_os_arquivos(ambiente):
    run_all.main([])

    csv = ambiente / "clean" / "clima_pontos_hora.csv"
    df = pd.read_csv(csv)
    assert df["ponto_id"].nunique() == len(config.PONTOS)
    assert len(df) == len(config.PONTOS) * 72
    assert not df.duplicated(subset=["ponto_id", "tempo_utc", "fonte"]).any()

    grade = json.loads((ambiente / "web" / "vento_grade.json").read_text(encoding="utf-8"))
    g = grade["grade"]
    assert len(grade["horas"]) == config.HORAS_JANELA
    assert len(grade["u"][0]) == g["n_lat"] * g["n_lon"]
    assert grade["u"][0][0] == pytest.approx(-6.0)   # vindo do leste a 6 m/s sopra para o oeste (u<0)

    ens = json.loads((ambiente / "web" / "enso.json").read_text(encoding="utf-8"))
    assert ens["ultimo"]["data"] == "2026-12"
    assert (ambiente / "clean" / "enso_mensal.csv").exists()

    estados = json.loads((ambiente / "web" / "estados.geojson").read_text(encoding="utf-8"))
    assert len(estados["features"]) == 27

    assert list((ambiente / "raw" / "open-meteo").glob("*.json"))   # bruto guardado


def test_rodar_duas_vezes_nao_duplica(ambiente):
    run_all.main(["--so", "previsao"])
    primeira = pd.read_csv(ambiente / "clean" / "clima_pontos_hora.csv")
    run_all.main(["--so", "previsao"])
    segunda = pd.read_csv(ambiente / "clean" / "clima_pontos_hora.csv")
    assert len(primeira) == len(segunda)


def test_etapa_com_falha_nao_impede_as_outras(ambiente, monkeypatch):
    def quebrado(*a, **k):
        raise RuntimeError("sem internet")

    monkeypatch.setattr(enso, "obter_texto", quebrado)
    with pytest.raises(SystemExit) as saida:
        run_all.main(["--so", "enso,previsao"])
    assert saida.value.code == 1
    assert (ambiente / "clean" / "clima_pontos_hora.csv").exists()   # a outra etapa rodou


def test_etapa_desconhecida():
    with pytest.raises(SystemExit):
        run_all.main(["--so", "banana"])


def test_dado_invalido_nao_chega_a_ser_gravado(ambiente, monkeypatch):
    horas = _horas_72h_a_partir_de_hoje()

    def vento_absurdo(url, params=None, **kw):
        lats = str(params["latitude"]).split(",")
        lons = str(params["longitude"]).split(",")
        return [item_fake(float(a), float(b), horas, config.ALTURA_VENTO_M, vel=150.0) for a, b in zip(lats, lons)]

    monkeypatch.setattr(clima_pontos, "obter_json", vento_absurdo)
    with pytest.raises(SystemExit):
        run_all.main(["--so", "previsao"])
    assert not (ambiente / "clean" / "clima_pontos_hora.csv").exists()
