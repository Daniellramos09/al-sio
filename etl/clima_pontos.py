"""Clima hora a hora nos pontos de interesse -> data/clean/clima_pontos_hora.csv

Dois modos:
  previsao   Open-Meteo forecast (últimos dias + próximos dias)
  historico  Open-Meteo archive (reanálise), precisa de --inicio e --fim

Cada execução é MESCLADA com o CSV que já existe (chave: ponto, hora, fonte),
então rodar de novo não duplica linhas.
"""
from __future__ import annotations

import argparse
import json
from datetime import datetime, timezone

import pandas as pd

from . import config
from .http import ErroAPI, obter_json
from .validar import validar_clima_pontos
from .vento import componentes_uv

ARQUIVO_SAIDA = "clima_pontos_hora.csv"
COLUNAS_SAIDA = [
    "ponto_id", "nome", "uf", "submercado", "tipo", "lat", "lon",
    "tempo_utc", "tempo_local",
    "temperatura_c", "chuva_mm", "nuvens_pct", "radiacao_wm2",
    "vento_ms", "vento_dir_graus", "vento_altura_m", "u_ms", "v_ms",
    "fonte", "baixado_em_utc",
]
VARIAVEIS_BASE = ["temperature_2m", "precipitation", "cloud_cover", "shortwave_radiation"]
TOLERANCIA_COORD_GRAUS = 0.5  # a API "gruda" o ponto na grade do modelo


def variaveis_hourly(altura: int) -> list[str]:
    return VARIAVEIS_BASE + [f"wind_speed_{altura}m", f"wind_direction_{altura}m"]


def _coords_params(pontos) -> dict:
    return {
        "latitude": ",".join(str(p.lat) for p in pontos),
        "longitude": ",".join(str(p.lon) for p in pontos),
    }


def montar_params_previsao(pontos, altura: int, dias_passados: int, dias_futuros: int) -> dict:
    params = _coords_params(pontos)
    params.update({
        "hourly": ",".join(variaveis_hourly(altura)),
        "wind_speed_unit": "ms",
        "past_days": dias_passados,
        "forecast_days": dias_futuros,
    })
    return params


def montar_params_historico(pontos, altura: int, inicio: str, fim: str) -> dict:
    params = _coords_params(pontos)
    params.update({
        "hourly": ",".join(variaveis_hourly(altura)),
        "wind_speed_unit": "ms",
        "start_date": inicio,
        "end_date": fim,
    })
    return params


def parse_resposta(resposta, pontos, altura: int, fonte: str, baixado_em: str) -> pd.DataFrame:
    """Converte a resposta do Open-Meteo (lista ou objeto) em tabela longa."""
    itens = resposta if isinstance(resposta, list) else [resposta]
    if len(itens) != len(pontos):
        raise ErroAPI(
            f"Pedi {len(pontos)} pontos e a API devolveu {len(itens)}. "
            "Rode `python -m etl.diagnostico` para ver o formato real."
        )

    col_vel = f"wind_speed_{altura}m"
    col_dir = f"wind_direction_{altura}m"
    quadros = []
    for ponto, item in zip(pontos, itens):
        horario = item.get("hourly")
        if not horario:
            raise ErroAPI(f"Sem bloco 'hourly' para {ponto.id}: {str(item)[:200]}")
        faltando = [c for c in variaveis_hourly(altura) + ["time"] if c not in horario]
        if faltando:
            raise ErroAPI(f"Variáveis ausentes para {ponto.id}: {faltando}")

        unidade = (item.get("hourly_units") or {}).get(col_vel)
        if unidade is not None and unidade != "m/s":
            raise ErroAPI(
                f"Unidade do vento inesperada para {ponto.id}: '{unidade}' (esperado 'm/s'). "
                "Os dados de vento seriam interpretados errado."
            )

        lat_api, lon_api = item.get("latitude"), item.get("longitude")
        if lat_api is not None and lon_api is not None:
            if (abs(lat_api - ponto.lat) > TOLERANCIA_COORD_GRAUS
                    or abs(lon_api - ponto.lon) > TOLERANCIA_COORD_GRAUS):
                raise ErroAPI(
                    f"{ponto.id}: pedi ({ponto.lat}, {ponto.lon}) e a API devolveu "
                    f"({lat_api}, {lon_api}). A ordem dos pontos pode ter se perdido."
                )

        df = pd.DataFrame({
            "tempo_utc": pd.to_datetime(horario["time"], utc=True),
            "temperatura_c": pd.Series(horario["temperature_2m"], dtype="float64"),
            "chuva_mm": pd.Series(horario["precipitation"], dtype="float64"),
            "nuvens_pct": pd.Series(horario["cloud_cover"], dtype="float64"),
            "radiacao_wm2": pd.Series(horario["shortwave_radiation"], dtype="float64"),
            "vento_ms": pd.Series(horario[col_vel], dtype="float64"),
            "vento_dir_graus": pd.Series(horario[col_dir], dtype="float64"),
        })
        u, v = componentes_uv(df["vento_ms"], df["vento_dir_graus"])
        df["u_ms"] = u
        df["v_ms"] = v
        df["vento_altura_m"] = altura
        df.insert(0, "ponto_id", ponto.id)
        df.insert(1, "nome", ponto.nome)
        df.insert(2, "uf", ponto.uf)
        df.insert(3, "submercado", ponto.submercado)
        df.insert(4, "tipo", ponto.tipo)
        df.insert(5, "lat", ponto.lat)
        df.insert(6, "lon", ponto.lon)
        df["fonte"] = fonte
        df["baixado_em_utc"] = baixado_em
        quadros.append(df)

    return pd.concat(quadros, ignore_index=True)


def finalizar(df: pd.DataFrame) -> pd.DataFrame:
    """Cria as colunas de texto de tempo, ordena e arredonda."""
    df = df.copy()
    local = df["tempo_utc"].dt.tz_convert(config.FUSO_LOCAL)
    df["tempo_local"] = local.dt.strftime("%Y-%m-%d %H:%M:%S")
    df["tempo_utc"] = df["tempo_utc"].dt.strftime("%Y-%m-%dT%H:%MZ")
    for coluna in ("temperatura_c", "vento_ms", "vento_dir_graus", "u_ms", "v_ms"):
        df[coluna] = df[coluna].round(2)
    for coluna in ("chuva_mm", "nuvens_pct", "radiacao_wm2"):
        df[coluna] = df[coluna].round(2)
    df = df.sort_values(["ponto_id", "tempo_utc", "fonte"]).reset_index(drop=True)
    return df[COLUNAS_SAIDA]


def mesclar_com_existente(novo: pd.DataFrame, caminho) -> pd.DataFrame:
    if not caminho.exists():
        return novo
    antigo = pd.read_csv(caminho, dtype={"ponto_id": "string"})
    antigo["ponto_id"] = antigo["ponto_id"].astype(str)
    junto = pd.concat([antigo, novo], ignore_index=True)
    junto = junto.drop_duplicates(subset=["ponto_id", "tempo_utc", "fonte"], keep="last")
    return junto.sort_values(["ponto_id", "tempo_utc", "fonte"]).reset_index(drop=True)


def salvar_bruto(nome: str, objeto) -> None:
    pasta = config.DATA_RAW / "open-meteo"
    pasta.mkdir(parents=True, exist_ok=True)
    carimbo = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    (pasta / f"{carimbo}_{nome}.json").write_text(
        json.dumps(objeto, ensure_ascii=False), encoding="utf-8"
    )


def executar(modo: str = "previsao", inicio: str | None = None, fim: str | None = None,
             dias_passados: int = 2, dias_futuros: int = 3) -> pd.DataFrame:
    config.garantir_pastas()
    pontos = list(config.PONTOS)
    baixado_em = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%MZ")

    if modo == "previsao":
        altura, url, fonte = config.ALTURA_VENTO_M, config.URL_PREVISAO, config.FONTE_PREVISAO
        params = montar_params_previsao(pontos, altura, dias_passados, dias_futuros)
    elif modo == "historico":
        if not inicio or not fim:
            raise SystemExit("Modo histórico precisa de --inicio AAAA-MM-DD e --fim AAAA-MM-DD.")
        altura = config.ALTURA_VENTO_HISTORICO_M
        url, fonte = config.URL_HISTORICO, config.FONTE_HISTORICO
        params = montar_params_historico(pontos, altura, inicio, fim)
    else:
        raise SystemExit(f"Modo desconhecido: {modo}")

    print(f"[clima_pontos] {modo}: {len(pontos)} pontos, vento a {altura} m")
    resposta = obter_json(url, params)
    salvar_bruto(f"clima_pontos_{modo}", resposta)

    novo = finalizar(parse_resposta(resposta, pontos, altura, fonte, baixado_em))
    caminho = config.DATA_CLEAN / ARQUIVO_SAIDA
    final = mesclar_com_existente(novo, caminho)

    relatorio = validar_clima_pontos(final)
    relatorio.imprimir("clima_pontos_hora")
    relatorio.levantar_se_erro()

    final.to_csv(caminho, index=False, encoding="utf-8")
    print(f"[clima_pontos] gravado {caminho} ({len(final)} linhas)")
    return final


def main(argv=None) -> None:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--modo", choices=["previsao", "historico"], default="previsao")
    ap.add_argument("--inicio", help="AAAA-MM-DD (histórico)")
    ap.add_argument("--fim", help="AAAA-MM-DD (histórico)")
    args = ap.parse_args(argv)
    executar(args.modo, args.inicio, args.fim)


if __name__ == "__main__":
    main()
