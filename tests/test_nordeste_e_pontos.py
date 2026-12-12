"""Grade fina do Nordeste, pontos do mapa e as novas opções do run_all (com internet falsa)."""
import json
from datetime import datetime, timedelta, timezone

import pytest

from etl import config, pontos_mapa, run_all, vento_grade
from etl.config import Grade
from etl.validar import validar_grade
from tests.conftest import horas_iso, item_fake


def test_grade_do_nordeste_cabe_dentro_da_grade_do_brasil():
    ne, br = config.GRADE_NORDESTE, config.GRADE
    assert (ne.n_lat, ne.n_lon) == (35, 31)
    assert len(ne.pontos()) == 1085
    assert br.lat_min <= ne.lat_min < ne.lat_max <= br.lat_max
    assert br.lon_min <= ne.lon_min < ne.lon_max <= br.lon_max
    assert ne.passo < br.passo


def test_passo_de_1_grau_tambem_fecha_nos_limites():
    g = Grade(lat_max=-1.0, lat_min=-18.0, lon_min=-49.0, lon_max=-34.0, passo=1.0)
    assert (g.n_lat, g.n_lon) == (18, 16)
    assert g.lats[-1] == -18.0 and g.lons[-1] == -34.0


def test_ordem_dos_pontos_do_nordeste_e_norte_para_sul_oeste_para_leste():
    pts = config.GRADE_NORDESTE.pontos()
    assert pts[0] == (-1.0, -49.0)
    assert pts[1] == (-1.0, -48.5)
    assert pts[-1] == (-18.0, -34.0)


def test_selecionar_janela_com_inicio_forcado():
    horas = horas_iso(72, "2026-12-11T00:00")
    agora = datetime(2026, 12, 11, 14, 37, tzinfo=timezone.utc)
    janela = vento_grade.selecionar_janela(horas, agora, 48, inicio_hora="2026-12-11T13:00")
    assert horas[janela][0] == "2026-12-11T13:00"


def test_montar_json_so_leva_regiao_quando_pedida():
    import numpy as np

    g = Grade(lat_max=0.0, lat_min=-1.0, lon_min=-2.0, lon_max=-1.0, passo=1.0)   # 2x2
    horas = horas_iso(2)
    m = np.full((4, 2), 3.0)
    sem = vento_grade.montar_json(g, 120, horas, m, m * 0 + 90, m * 0, "2026-12-11T00:00Z")
    com = vento_grade.montar_json(g, 120, horas, m, m * 0 + 90, m * 0, "2026-12-11T00:00Z", "Nordeste")
    assert "regiao" not in sem
    assert com["regiao"] == "Nordeste"


# ---------------------------------------------------------------- ETL com internet falsa
def _horas_72h():
    base = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
    return [(base + timedelta(hours=i)).strftime("%Y-%m-%dT%H:%M") for i in range(72)]


@pytest.fixture
def ambiente(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "DATA_RAW", tmp_path / "raw")
    monkeypatch.setattr(config, "DATA_CLEAN", tmp_path / "clean")
    monkeypatch.setattr(config, "WEB_DATA", tmp_path / "web")
    horas = _horas_72h()
    chamadas = []

    def falso_json(url, params=None, **kw):
        lats = [float(x) for x in str(params["latitude"]).split(",")]
        lons = [float(x) for x in str(params["longitude"]).split(",")]
        chamadas.append(len(lats))
        return [item_fake(la, lo, horas, config.ALTURA_VENTO_M, vel=7.0, direcao=60.0, chuva=0.1)
                for la, lo in zip(lats, lons)]

    monkeypatch.setattr(vento_grade, "obter_json", falso_json)
    return tmp_path, chamadas


def test_executar_nordeste_grava_arquivo_valido(ambiente):
    tmp, chamadas = ambiente
    saida = vento_grade.executar_nordeste()

    arquivo = tmp / "web" / "vento_grade_nordeste.json"
    obj = json.loads(arquivo.read_text(encoding="utf-8"))
    assert obj["regiao"] == "Nordeste"
    assert obj["grade"]["passo"] == 0.5
    assert len(obj["u"][0]) == 35 * 31
    assert len(obj["horas"]) == config.HORAS_JANELA
    assert not validar_grade(obj).erros
    assert sum(chamadas) == 1085 and max(chamadas) == config.PONTOS_POR_CHAMADA
    assert saida["horas"] == obj["horas"]


def test_nordeste_usa_a_mesma_janela_da_grade_principal(ambiente):
    tmp, _ = ambiente
    agora = datetime.now(timezone.utc)
    # a grade principal "rodou" há 2 h: a janela dela começa duas horas atrás
    inicio_base = (agora - timedelta(hours=2)).strftime("%Y-%m-%dT%H:00")
    (tmp / "web").mkdir(parents=True, exist_ok=True)
    (tmp / "web" / "vento_grade.json").write_text(json.dumps({"horas": [inicio_base]}), encoding="utf-8")

    horas_disponiveis = set(_horas_72h())
    if inicio_base not in horas_disponiveis:
        pytest.skip("às 0h-1h UTC a hora de duas horas atrás cai no dia anterior")

    obj = vento_grade.executar_nordeste()
    assert obj["horas"][0] == inicio_base


def test_nordeste_ignora_arquivo_base_antigo(ambiente):
    tmp, _ = ambiente
    (tmp / "web").mkdir(parents=True, exist_ok=True)
    (tmp / "web" / "vento_grade.json").write_text(json.dumps({"horas": ["2020-01-01T00:00"]}), encoding="utf-8")
    obj = vento_grade.executar_nordeste()
    corte = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:00")
    assert obj["horas"][0] >= corte


def test_nordeste_ignora_arquivo_base_quebrado(ambiente):
    tmp, _ = ambiente
    (tmp / "web").mkdir(parents=True, exist_ok=True)
    (tmp / "web" / "vento_grade.json").write_text("{não é json", encoding="utf-8")
    assert vento_grade.executar_nordeste()["regiao"] == "Nordeste"


# ---------------------------------------------------------------- pontos do mapa
def test_pontos_json_tem_todos_os_pontos_e_o_aviso(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "WEB_DATA", tmp_path / "web")
    pontos_mapa.executar()
    obj = json.loads((tmp_path / "web" / "pontos.json").read_text(encoding="utf-8"))
    assert len(obj["pontos"]) == len(config.PONTOS)
    assert "aproximadas" in obj["aviso"].lower()
    primeiro = obj["pontos"][0]
    assert set(primeiro) == {"id", "nome", "uf", "submercado", "tipo", "lat", "lon"}
    assert {p["tipo"] for p in obj["pontos"]} == {"capital", "polo_eolico", "hidreletrica"}
    assert len({p["id"] for p in obj["pontos"]}) == len(obj["pontos"])


def test_todos_os_pontos_caem_dentro_da_grade_do_brasil():
    g = config.GRADE
    for p in config.PONTOS:
        assert g.lat_min <= p.lat <= g.lat_max and g.lon_min <= p.lon <= g.lon_max, p.id


# ---------------------------------------------------------------- run_all
def test_etapas_novas_existem_no_run_all():
    assert {"nordeste", "pontos"} <= set(run_all.ETAPAS)


def test_run_all_sem_pula_a_etapa_pedida(ambiente, monkeypatch):
    tmp, chamadas = ambiente
    rodadas = []
    monkeypatch.setitem(run_all.ETAPAS, "previsao", lambda: rodadas.append("previsao"))
    monkeypatch.setitem(run_all.ETAPAS, "enso", lambda: rodadas.append("enso"))
    monkeypatch.setitem(run_all.ETAPAS, "malha", lambda: rodadas.append("malha"))
    run_all.main(["--sem", "nordeste"])
    assert (tmp / "web" / "vento_grade.json").exists()
    assert not (tmp / "web" / "vento_grade_nordeste.json").exists()
    assert (tmp / "web" / "pontos.json").exists()


def test_run_all_padrao_gera_nordeste_e_pontos(ambiente, monkeypatch):
    tmp, _ = ambiente
    for nome in ("previsao", "enso", "malha"):
        monkeypatch.setitem(run_all.ETAPAS, nome, lambda: None)
    run_all.main([])
    base = json.loads((tmp / "web" / "vento_grade.json").read_text(encoding="utf-8"))
    ne = json.loads((tmp / "web" / "vento_grade_nordeste.json").read_text(encoding="utf-8"))
    assert base["horas"] == ne["horas"]          # o site só junta as duas se as horas forem iguais
    assert (tmp / "web" / "pontos.json").exists()


def test_run_all_sem_etapa_desconhecida():
    with pytest.raises(SystemExit):
        run_all.main(["--sem", "banana"])


# ---------------------------------------------------------------- diagnóstico
def test_diagnostico_lote_de_100_pontos_com_internet_falsa(monkeypatch):
    from etl import diagnostico

    horas = horas_iso(24)

    def falso(url, params=None, **kw):
        lats = str(params["latitude"]).split(",")
        lons = str(params["longitude"]).split(",")
        return [item_fake(float(a), float(b), horas, config.ALTURA_VENTO_M) for a, b in zip(lats, lons)]

    monkeypatch.setattr(diagnostico, "obter_json", falso)
    texto = diagnostico.testar_lote_de_100_pontos()
    assert "100 pontos" in texto and "1085" in texto


def test_diagnostico_lote_com_resposta_curta_falha_com_mensagem_clara(monkeypatch):
    from etl import diagnostico

    monkeypatch.setattr(diagnostico, "obter_json", lambda *a, **k: [item_fake(-1.0, -49.0, horas_iso(24))])
    with pytest.raises(RuntimeError, match="vieram 1"):
        diagnostico.testar_lote_de_100_pontos()
