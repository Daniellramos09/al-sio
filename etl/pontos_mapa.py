"""Pontos de referência para o mapa -> web/public/data/pontos.json (não usa internet).

O site desenha estes pontos ao aproximar o mapa. As coordenadas vêm de etl/config.py
e são APROXIMADAS (centro da cidade ou da região): não são as posições oficiais de
usinas ou parques.
"""
from __future__ import annotations

import json

from . import config

AVISO = (
    "Posições aproximadas (centro da cidade ou da região). Não são as coordenadas "
    "oficiais de usinas ou parques."
)


def montar_json() -> dict:
    return {
        "aviso": AVISO,
        "pontos": [
            {
                "id": p.id, "nome": p.nome, "uf": p.uf, "submercado": p.submercado,
                "tipo": p.tipo, "lat": p.lat, "lon": p.lon,
            }
            for p in config.PONTOS
        ],
    }


def executar() -> dict:
    config.garantir_pastas()
    saida = montar_json()
    caminho = config.WEB_DATA / "pontos.json"
    caminho.write_text(json.dumps(saida, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"[pontos_mapa] gravado {caminho} ({len(saida['pontos'])} pontos)")
    return saida


def main(argv=None) -> None:
    executar()


if __name__ == "__main__":
    main()
