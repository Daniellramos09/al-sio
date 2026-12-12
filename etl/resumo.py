"""Resumo por ponto de data/clean/clima_pontos_hora.csv.

Serve para CONFERIR no Power BI: os mesmos números (linhas, vento médio,
chuva total, nulos) precisam bater lá. Ver docs/VERIFICACAO_PYTHON.md.
"""
from __future__ import annotations

import pandas as pd

from . import config


def resumir(df: pd.DataFrame) -> pd.DataFrame:
    grupos = df.groupby("ponto_id")
    resumo = pd.DataFrame({
        "linhas": grupos.size(),
        "primeira_hora_utc": grupos["tempo_utc"].min(),
        "ultima_hora_utc": grupos["tempo_utc"].max(),
        "vento_medio_ms": grupos["vento_ms"].mean().round(3),
        "vento_max_ms": grupos["vento_ms"].max().round(2),
        "chuva_total_mm": grupos["chuva_mm"].sum().round(2),
        "nulos_vento": grupos["vento_ms"].apply(lambda s: int(s.isna().sum())),
    })
    return resumo.reset_index()


def main(argv=None) -> None:
    caminho = config.DATA_CLEAN / "clima_pontos_hora.csv"
    if not caminho.exists():
        raise SystemExit(f"{caminho} não existe. Rode `python -m etl.clima_pontos` primeiro.")
    df = pd.read_csv(caminho)
    resumo = resumir(df)
    print(resumo.to_string(index=False))
    print(f"\nTotal: {len(df)} linhas, {df['ponto_id'].nunique()} pontos")


if __name__ == "__main__":
    main()
