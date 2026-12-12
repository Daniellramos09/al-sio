import pandas as pd
import pytest

from etl import clima_pontos as cp
from etl import config, malha_estados, resumo
from etl.http import ErroAPI
from tests.conftest import horas_iso, item_fake


def _geojson_fake(codigos=None):
    codigos = list(config.UF_IBGE) if codigos is None else codigos
    return {
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature",
                "properties": {"codarea": str(cod)},
                "geometry": {"type": "Polygon",
                             "coordinates": [[[-50.123456, -10.987654], [-49.0, -10.0], [-50.0, -9.0], [-50.123456, -10.987654]]]},
            }
            for cod in codigos
        ],
    }


def test_preparar_poe_sigla_e_arredonda():
    saida = malha_estados.preparar(_geojson_fake())
    assert len(saida["features"]) == 27
    primeira = saida["features"][0]
    assert primeira["properties"] == {"sigla": "RO", "nome": "Rondônia"}
    assert primeira["geometry"]["coordinates"][0][0] == [-50.123, -10.988]


def test_preparar_rejeita_quantidade_errada():
    with pytest.raises(ErroAPI, match="27"):
        malha_estados.preparar(_geojson_fake([11, 12]))


def test_preparar_rejeita_codigo_desconhecido():
    with pytest.raises(ErroAPI, match="código"):
        malha_estados.preparar(_geojson_fake([99] + list(config.UF_IBGE)[1:]))


def test_preparar_rejeita_formato_que_nao_e_geojson():
    with pytest.raises(ErroAPI):
        malha_estados.preparar({"foo": "bar"})


def test_todos_os_pontos_tem_ids_unicos_e_coordenadas_dentro_da_grade():
    ids = [p.id for p in config.PONTOS]
    assert len(ids) == len(set(ids))
    g = config.GRADE
    for p in config.PONTOS:
        assert g.lat_min <= p.lat <= g.lat_max, p.id
        assert g.lon_min <= p.lon <= g.lon_max, p.id
        assert p.submercado in {"NE", "N", "S", "SE/CO"}, p.id
        assert p.uf in {sigla for sigla, _ in config.UF_IBGE.values()}, p.id


def test_resumo_por_ponto(dois_pontos):
    horas = horas_iso(4)
    resposta = [item_fake(p.lat, p.lon, horas, 120, vel=v, chuva=1.5) for p, v in zip(dois_pontos, (4.0, 8.0))]
    df = cp.finalizar(cp.parse_resposta(resposta, dois_pontos, 120, "t", "x"))
    r = resumo.resumir(df).set_index("ponto_id")
    assert r.loc["a", "linhas"] == 4
    assert r.loc["a", "vento_medio_ms"] == pytest.approx(4.0)
    assert r.loc["b", "vento_medio_ms"] == pytest.approx(8.0)
    assert r.loc["b", "chuva_total_mm"] == pytest.approx(6.0)
    assert r.loc["a", "nulos_vento"] == 0
