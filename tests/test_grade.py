from datetime import datetime, timezone

import numpy as np
import pytest

from etl import vento_grade
from etl.config import Grade
from etl.http import ErroAPI
from etl.validar import validar_grade
from tests.conftest import horas_iso, item_fake


def test_grade_padrao_tem_21_por_21():
    g = Grade()
    assert (g.n_lat, g.n_lon) == (21, 21)
    assert len(g.pontos()) == 441


def test_ordem_linha_maior_norte_para_sul_oeste_para_leste():
    g = Grade()
    pts = g.pontos()
    assert pts[0] == (6.0, -74.0)
    assert pts[1] == (6.0, -72.0)           # anda para leste primeiro
    assert pts[g.n_lon] == (4.0, -74.0)     # depois desce uma linha
    assert pts[-1] == (-34.0, -34.0)


def test_passo_diferente():
    g = Grade(passo=4.0)
    assert (g.n_lat, g.n_lon) == (11, 11)


def test_lotes_cobrem_tudo_sem_repetir():
    pts = Grade().pontos()
    partes = list(vento_grade.lotes(pts, 100))
    assert [len(p) for p in partes] == [100, 100, 100, 100, 41]
    assert [x for p in partes for x in p] == pts


def test_selecionar_janela_comeca_na_hora_cheia_atual():
    horas = horas_iso(72, "2026-12-11T00:00")
    agora = datetime(2026, 12, 11, 14, 37, tzinfo=timezone.utc)
    janela = vento_grade.selecionar_janela(horas, agora, 48)
    assert horas[janela][0] == "2026-12-11T14:00"
    assert len(horas[janela]) == 48  # 14h + 48h = 62 <= 72 horas disponíveis


def test_selecionar_janela_pode_ficar_mais_curta_no_fim_da_serie():
    horas = horas_iso(72, "2026-12-11T00:00")
    agora = datetime(2026, 12, 13, 20, 0, tzinfo=timezone.utc)
    janela = vento_grade.selecionar_janela(horas, agora, 48)
    assert len(horas[janela]) == 4  # 20h, 21h, 22h, 23h


def test_selecionar_janela_sem_horas_futuras_levanta_erro():
    horas = horas_iso(24, "2026-12-01T00:00")
    with pytest.raises(ErroAPI):
        vento_grade.selecionar_janela(horas, datetime(2026, 12, 11, tzinfo=timezone.utc), 48)


def test_parse_lote_formato_basico():
    pares = [(6.0, -74.0), (6.0, -72.0)]
    horas = horas_iso(3)
    resposta = [item_fake(*p, horas, vel=v) for p, v in zip(pares, (4.0, 8.0))]
    h, vel, direcao, chuva = vento_grade.parse_lote(resposta, pares, 120)
    assert h == horas
    assert vel.shape == direcao.shape == chuva.shape == (2, 3)
    assert vel[0, 0] == 4.0 and vel[1, 0] == 8.0


def test_parse_lote_unidade_errada_levanta_erro():
    pares = [(6.0, -74.0)]
    resposta = [item_fake(6.0, -74.0, horas_iso(2), unidade="km/h")]
    with pytest.raises(ErroAPI, match="Unidade"):
        vento_grade.parse_lote(resposta, pares, 120)


def test_parse_lote_quantidade_diferente_levanta_erro():
    with pytest.raises(ErroAPI):
        vento_grade.parse_lote([item_fake(6.0, -74.0, horas_iso(2))], [(6.0, -74.0), (6.0, -72.0)], 120)


def test_parse_lote_eixos_de_tempo_diferentes_levantam_erro():
    pares = [(6.0, -74.0), (6.0, -72.0)]
    resposta = [item_fake(6.0, -74.0, horas_iso(2)), item_fake(6.0, -72.0, horas_iso(3))]
    with pytest.raises(ErroAPI, match="tempo"):
        vento_grade.parse_lote(resposta, pares, 120)


def test_montar_json_formato_e_nulos():
    g = Grade(passo=20.0)  # 3x3 = 9 pontos
    n_pontos, n_horas = g.n_lat * g.n_lon, 4
    vel = np.full((n_pontos, n_horas), 5.0)
    direcao = np.full((n_pontos, n_horas), 270.0)   # vindo do oeste -> u positivo
    chuva = np.zeros((n_pontos, n_horas))
    vel[2, 1] = np.nan
    saida = vento_grade.montar_json(g, 120, horas_iso(n_horas), vel, direcao, chuva, "2026-12-11T00:00Z")

    assert len(saida["u"]) == n_horas and len(saida["u"][0]) == n_pontos
    assert saida["u"][0][0] == pytest.approx(5.0)
    assert saida["v"][0][0] == pytest.approx(0.0, abs=1e-6)
    assert saida["u"][1][2] is None  # NaN virou null
    assert saida["grade"]["n_lat"] == 3


def test_validar_grade_aceita_json_bom_e_rejeita_tamanho_errado():
    g = Grade(passo=20.0)
    n_pontos, n_horas = g.n_lat * g.n_lon, 3
    ok = vento_grade.montar_json(
        g, 120, horas_iso(n_horas),
        np.full((n_pontos, n_horas), 5.0), np.full((n_pontos, n_horas), 90.0),
        np.zeros((n_pontos, n_horas)), "x",
    )
    assert validar_grade(ok).ok

    ruim = dict(ok)
    ruim["u"] = [linha[:-1] for linha in ok["u"]]
    assert not validar_grade(ruim).ok


def test_baixar_campos_preserva_a_ordem_dos_pontos_entre_lotes(monkeypatch):
    """Cada ponto recebe um vento = |latitude| m/s; a matriz final precisa seguir a ordem da grade."""
    grade = Grade(lat_max=6.0, lat_min=-34.0, lon_min=-74.0, lon_max=-34.0, passo=2.0)
    monkeypatch.setattr("etl.config.PONTOS_POR_CHAMADA", 100)
    horas = horas_iso(3)
    chamadas = []

    def falso_obter_json(url, params=None, **kw):
        lats = [float(x) for x in params["latitude"].split(",")]
        lons = [float(x) for x in params["longitude"].split(",")]
        chamadas.append(len(lats))
        return [item_fake(la, lo, horas, vel=abs(la) + 1.0) for la, lo in zip(lats, lons)]

    monkeypatch.setattr(vento_grade, "obter_json", falso_obter_json)
    h, vel, direcao, chuva = vento_grade.baixar_campos(grade, 120)

    assert chamadas == [100, 100, 100, 100, 41]
    assert vel.shape == (441, 3)
    esperado = np.array([abs(lat) + 1.0 for lat, _ in grade.pontos()])
    assert np.allclose(vel[:, 0], esperado)
