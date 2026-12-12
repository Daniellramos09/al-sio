"""Contornos dos estados (IBGE) -> web/public/data/estados.geojson

Roda uma vez (ou quando quiser atualizar). O site funciona sem este arquivo,
só que sem os contornos.

NÃO CONFERIDO: o endereço e os parâmetros da API de malhas do IBGE foram escritos
da documentação. Se falhar, baixe a malha de UFs em formato GeoJSON no site do IBGE
e use:  python -m etl.malha_estados --arquivo caminho/do/arquivo.geojson
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

from . import config
from .http import ErroAPI, obter_json


def _arredondar(coords, casas: int = 3):
    if isinstance(coords, (int, float)):
        return round(coords, casas)
    return [_arredondar(c, casas) for c in coords]


def preparar(geojson: dict) -> dict:
    """Mantém só geometria + sigla/nome e arredonda coordenadas."""
    if geojson.get("type") != "FeatureCollection" or not geojson.get("features"):
        raise ErroAPI("O arquivo não é um GeoJSON FeatureCollection com features.")
    saida = []
    for feature in geojson["features"]:
        props = feature.get("properties") or {}
        codigo = props.get("codarea") or props.get("CD_UF") or props.get("codigo")
        try:
            sigla, nome = config.UF_IBGE[int(codigo)]
        except (TypeError, ValueError, KeyError) as exc:
            raise ErroAPI(
                f"Feature sem código de UF reconhecível (propriedades: {props}). "
                "Ajuste `preparar` para o formato real."
            ) from exc
        geom = feature.get("geometry") or {}
        saida.append({
            "type": "Feature",
            "properties": {"sigla": sigla, "nome": nome},
            "geometry": {"type": geom.get("type"), "coordinates": _arredondar(geom.get("coordinates", []))},
        })
    if len(saida) != len(config.UF_IBGE):
        raise ErroAPI(f"Esperava {len(config.UF_IBGE)} UFs e encontrei {len(saida)}.")
    return {"type": "FeatureCollection", "features": saida}


def executar(arquivo: str | None = None) -> None:
    config.garantir_pastas()
    if arquivo:
        bruto = json.loads(Path(arquivo).read_text(encoding="utf-8"))
    else:
        print("[malha] baixando malha das UFs do IBGE")
        bruto = obter_json(config.URL_IBGE_MALHA, config.PARAMS_IBGE_MALHA)
    saida = preparar(bruto)
    caminho = config.WEB_DATA / "estados.geojson"
    caminho.write_text(json.dumps(saida, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"[malha] gravado {caminho} ({caminho.stat().st_size / 1024:.0f} KB, {len(saida['features'])} UFs)")


def main(argv=None) -> None:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--arquivo", help="GeoJSON local em vez de baixar do IBGE")
    executar(ap.parse_args(argv).arquivo)


if __name__ == "__main__":
    main()
