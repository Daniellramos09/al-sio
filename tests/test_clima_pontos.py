import numpy as np
import pandas as pd
import pytest

from etl import clima_pontos as cp
from etl.http import ErroAPI
from tests.conftest import horas_iso, item_fake

ALTURA = 120


def _resposta(pontos, horas, **kw):
    return [item_fake(p.lat, p.lon, horas, ALTURA, **kw) for p in pontos]


def test_parse_lista_com_dois_pontos(dois_pontos):
    horas = horas_iso(3)
    df = cp.parse_resposta(_resposta(dois_pontos, horas, vel=10.0, direcao=270.0),
                           dois_pontos, ALTURA, "teste", "2026-12-11T00:00Z")
    assert len(df) == 6
    assert set(df["ponto_id"]) == {"a", "b"}
    assert df["u_ms"].iloc[0] == pytest.approx(10.0)      # vindo do oeste
    assert df["v_ms"].iloc[0] == pytest.approx(0.0, abs=1e-9)
    assert (df["vento_altura_m"] == ALTURA).all()
    assert str(df["tempo_utc"].dt.tz) == "UTC"


def test_parse_objeto_unico_quando_so_um_ponto(dois_pontos):
    um = dois_pontos[:1]
    resposta = item_fake(um[0].lat, um[0].lon, horas_iso(2), ALTURA)   # dict, não lista
    df = cp.parse_resposta(resposta, um, ALTURA, "teste", "x")
    assert len(df) == 2


def test_quantidade_de_pontos_diferente_levanta_erro(dois_pontos):
    with pytest.raises(ErroAPI):
        cp.parse_resposta(_resposta(dois_pontos[:1], horas_iso(2)), dois_pontos, ALTURA, "t", "x")


def test_unidade_inesperada_levanta_erro(dois_pontos):
    with pytest.raises(ErroAPI, match="Unidade"):
        cp.parse_resposta(_resposta(dois_pontos, horas_iso(2), unidade="km/h"), dois_pontos, ALTURA, "t", "x")


def test_coordenada_muito_distante_levanta_erro(dois_pontos):
    resposta = _resposta(dois_pontos, horas_iso(2))
    resposta[0]["latitude"] = 10.0   # a API devolveu outro lugar
    with pytest.raises(ErroAPI, match="ordem"):
        cp.parse_resposta(resposta, dois_pontos, ALTURA, "t", "x")


def test_variavel_ausente_levanta_erro(dois_pontos):
    resposta = _resposta(dois_pontos, horas_iso(2))
    del resposta[1]["hourly"]["cloud_cover"]
    with pytest.raises(ErroAPI, match="ausentes"):
        cp.parse_resposta(resposta, dois_pontos, ALTURA, "t", "x")


def test_valores_nulos_viram_nan(dois_pontos):
    resposta = _resposta(dois_pontos, horas_iso(3))
    resposta[0]["hourly"][f"wind_speed_{ALTURA}m"][1] = None
    df = cp.parse_resposta(resposta, dois_pontos, ALTURA, "t", "x")
    assert df["vento_ms"].isna().sum() == 1
    assert df["u_ms"].isna().sum() == 1


def test_finalizar_converte_para_horario_de_brasilia(dois_pontos):
    resposta = _resposta(dois_pontos, horas_iso(2, "2026-12-11T03:00"))
    df = cp.finalizar(cp.parse_resposta(resposta, dois_pontos, ALTURA, "t", "x"))
    assert df["tempo_utc"].iloc[0] == "2026-12-11T03:00Z"
    assert df["tempo_local"].iloc[0] == "2026-12-11 00:00:00"   # UTC-3
    assert list(df.columns) == cp.COLUNAS_SAIDA


def test_mesclar_nao_duplica_e_mantem_o_mais_novo(dois_pontos, tmp_path):
    caminho = tmp_path / "x.csv"
    antigo = cp.finalizar(cp.parse_resposta(_resposta(dois_pontos, horas_iso(3), vel=5.0),
                                            dois_pontos, ALTURA, "f", "antigo"))
    antigo.to_csv(caminho, index=False)
    novo = cp.finalizar(cp.parse_resposta(_resposta(dois_pontos, horas_iso(4), vel=9.0),
                                          dois_pontos, ALTURA, "f", "novo"))
    junto = cp.mesclar_com_existente(novo, caminho)
    assert len(junto) == 8                       # 2 pontos x 4 horas, sem repetir
    assert (junto["vento_ms"] == 9.0).all()      # o novo substituiu o antigo
    assert (junto["baixado_em_utc"] == "novo").all()


def test_mesclar_sem_arquivo_devolve_o_novo(dois_pontos, tmp_path):
    novo = cp.finalizar(cp.parse_resposta(_resposta(dois_pontos, horas_iso(2)), dois_pontos, ALTURA, "t", "x"))
    assert cp.mesclar_com_existente(novo, tmp_path / "nao_existe.csv").equals(novo)


def test_params_mantem_a_ordem_dos_pontos(dois_pontos):
    p = cp.montar_params_previsao(dois_pontos, 120, 2, 3)
    assert p["latitude"] == "-3.73,-30.03"
    assert p["longitude"] == "-38.52,-51.23"
    assert p["wind_speed_unit"] == "ms"
    assert "wind_speed_120m" in p["hourly"] and "wind_direction_120m" in p["hourly"]


def test_csv_final_passa_na_validacao(dois_pontos):
    from etl.validar import validar_clima_pontos

    df = cp.finalizar(cp.parse_resposta(_resposta(dois_pontos, horas_iso(48)), dois_pontos, ALTURA, "t", "x"))
    assert validar_clima_pontos(df).ok
