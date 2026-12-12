"""Apoio dos testes.

ATENÇÃO: as respostas falsas abaixo foram escritas a partir da documentação
do Open-Meteo, NÃO de uma chamada real. Elas provam que o código trata o formato
que eu ASSUMI. Quem prova que o formato assumido é o real é `python -m etl.diagnostico`.
"""
from __future__ import annotations

import pytest

from etl.config import Ponto


@pytest.fixture
def dois_pontos():
    return [
        Ponto("a", "Ponto A", "CE", "NE", -3.73, -38.52, "capital"),
        Ponto("b", "Ponto B", "RS", "S", -30.03, -51.23, "capital"),
    ]


def horas_iso(n: int, inicio: str = "2026-12-11T00:00"):
    from datetime import datetime, timedelta

    base = datetime.strptime(inicio, "%Y-%m-%dT%H:%M")
    return [(base + timedelta(hours=i)).strftime("%Y-%m-%dT%H:%M") for i in range(n)]


def item_fake(lat, lon, horas, altura=120, vel=5.0, direcao=90.0, chuva=0.0,
              unidade="m/s", extra_hourly=True):
    n = len(horas)
    hourly = {
        "time": horas,
        f"wind_speed_{altura}m": [vel] * n,
        f"wind_direction_{altura}m": [direcao] * n,
        "precipitation": [chuva] * n,
    }
    if extra_hourly:
        hourly.update({
            "temperature_2m": [25.0] * n,
            "cloud_cover": [40.0] * n,
            "shortwave_radiation": [300.0] * n,
        })
    return {
        "latitude": lat,
        "longitude": lon,
        "hourly_units": {f"wind_speed_{altura}m": unidade},
        "hourly": hourly,
    }
