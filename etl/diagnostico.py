"""Teste rápido de cada fonte de dados, com uma chamada pequena cada.

Rode ANTES de qualquer outra coisa:  python -m etl.diagnostico

Este código foi escrito sem acesso às fontes reais. Este diagnóstico existe
para descobrir, em segundos, qual suposição estava errada (endereço, parâmetro,
formato). Se algo falhar, copie a saída inteira e envie para ajustar o código.
"""
from __future__ import annotations

import json
import sys
import time
from datetime import date, timedelta

from . import config, enso, malha_estados
from .clima_pontos import parse_resposta, variaveis_hourly
from .http import obter_json, obter_texto


def _resumo_json(obj, limite: int = 600) -> str:
    return json.dumps(obj, ensure_ascii=False)[:limite]


def testar_previsao_um_ponto():
    p = config.PONTOS[0]
    altura = config.ALTURA_VENTO_M
    params = {
        "latitude": p.lat, "longitude": p.lon,
        "hourly": ",".join(variaveis_hourly(altura)),
        "wind_speed_unit": "ms", "forecast_days": 1,
    }
    resp = obter_json(config.URL_PREVISAO, params)
    unidades = resp.get("hourly_units", {})
    df = parse_resposta(resp, [p], altura, "diagnostico", "diagnostico")
    return (f"{len(df)} horas; unidade do vento = {unidades.get(f'wind_speed_{altura}m')!r}; "
            f"vento a {altura} m na primeira hora = {df['vento_ms'].iloc[0]} m/s")


def testar_previsao_varios_pontos():
    pontos = list(config.PONTOS[:3])
    altura = config.ALTURA_VENTO_M
    params = {
        "latitude": ",".join(str(p.lat) for p in pontos),
        "longitude": ",".join(str(p.lon) for p in pontos),
        "hourly": f"wind_speed_{altura}m,wind_direction_{altura}m,precipitation",
        "wind_speed_unit": "ms", "forecast_days": 1,
    }
    resp = obter_json(config.URL_PREVISAO, params)
    tipo = type(resp).__name__
    n = len(resp) if isinstance(resp, list) else 1
    if tipo != "list" or n != len(pontos):
        raise RuntimeError(f"esperava lista com {len(pontos)} itens; veio {tipo} com {n}: {_resumo_json(resp)}")
    horas = resp[0]["hourly"]["time"]
    return f"lista com {n} itens; {len(horas)} horas; primeiro instante {horas[0]!r} (deve estar em UTC)"


def testar_lote_de_100_pontos():
    """Do tamanho de cada chamada da grade fina do Nordeste (100 pontos de uma vez, 1 dia)."""
    pares = config.GRADE_NORDESTE.pontos()[:config.PONTOS_POR_CHAMADA]
    altura = config.ALTURA_VENTO_M
    params = {
        "latitude": ",".join(str(la) for la, _ in pares),
        "longitude": ",".join(str(lo) for _, lo in pares),
        "hourly": f"wind_speed_{altura}m,wind_direction_{altura}m,precipitation",
        "wind_speed_unit": "ms", "forecast_days": 1,
    }
    inicio = time.monotonic()
    resp = obter_json(config.URL_PREVISAO, params)
    segundos = time.monotonic() - inicio
    n = len(resp) if isinstance(resp, list) else 1
    if n != len(pares):
        raise RuntimeError(f"pedi {len(pares)} pontos e vieram {n}: {_resumo_json(resp)}")
    return (f"{n} pontos em {segundos:.1f} s. A grade do Nordeste faz {len(config.GRADE_NORDESTE.pontos())} "
            f"pontos por rodada (~{-(-len(config.GRADE_NORDESTE.pontos()) // config.PONTOS_POR_CHAMADA)} chamadas); "
            "se aparecer erro 429 depois, o limite do Open-Meteo foi atingido: espere e rode de novo.")


def testar_historico():
    p = config.PONTOS[0]
    altura = config.ALTURA_VENTO_HISTORICO_M
    fim = date.today() - timedelta(days=10)
    inicio = fim - timedelta(days=1)
    params = {
        "latitude": p.lat, "longitude": p.lon,
        "hourly": ",".join(variaveis_hourly(altura)),
        "wind_speed_unit": "ms",
        "start_date": inicio.isoformat(), "end_date": fim.isoformat(),
    }
    resp = obter_json(config.URL_HISTORICO, params)
    df = parse_resposta(resp, [p], altura, "diagnostico", "diagnostico")
    return f"{len(df)} horas de {inicio} a {fim}; vento a {altura} m ok"


def testar_noaa():
    texto = obter_texto(config.URL_NOAA_NINO)
    df = enso.enriquecer(enso.parse_ascii(texto))
    ultimo = df.dropna(subset=["nino34_anom_3m"]).iloc[-1]
    return (f"{len(df)} meses; último {ultimo['data']}: anomalia {ultimo['nino34_anom']:+.2f} °C, "
            f"média 3 meses {ultimo['nino34_anom_3m']:+.2f} °C ({ultimo['categoria_3m']})")


def testar_ibge():
    bruto = obter_json(config.URL_IBGE_MALHA, config.PARAMS_IBGE_MALHA)
    saida = malha_estados.preparar(bruto)
    return f"{len(saida['features'])} UFs reconhecidas"


TESTES = [
    ("Open-Meteo previsão, 1 ponto", testar_previsao_um_ponto),
    ("Open-Meteo previsão, vários pontos", testar_previsao_varios_pontos),
    ("Open-Meteo previsão, lote de 100 pontos", testar_lote_de_100_pontos),
    ("Open-Meteo histórico (reanálise)", testar_historico),
    ("NOAA Niño 3.4", testar_noaa),
    ("IBGE malha dos estados", testar_ibge),
]


def main(argv=None) -> None:
    falhas = 0
    for nome, funcao in TESTES:
        try:
            detalhe = funcao()
            print(f"[OK]    {nome}: {detalhe}")
        except Exception as exc:  # noqa: BLE001 - queremos ver QUALQUER falha aqui
            falhas += 1
            print(f"[FALHA] {nome}: {type(exc).__name__}: {exc}")
    print()
    if falhas:
        print(f"{falhas} de {len(TESTES)} testes falharam. Envie esta saída inteira para ajustar o código.")
        sys.exit(1)
    print("Tudo respondeu como esperado. Pode rodar: python -m etl.run_all")


if __name__ == "__main__":
    main()
