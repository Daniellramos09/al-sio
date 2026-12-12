"""Índice Niño 3.4 (El Niño / La Niña) -> data/clean/enso_mensal.csv + web/public/data/enso.json

Fonte: NOAA CPC, arquivo mensal ERSSTv5 com anomalias na base 1991-2020.

IMPORTANTE: o que sai daqui é uma APROXIMAÇÃO para visualização. O índice
oficial (ONI, e o RONI que o CPC passou a usar em 2026) usa base móvel e regras
de 5 trimestres consecutivos. Para decisões, consulte o boletim do CPC/NOAA e do INMET.

Formato esperado do arquivo (10 colunas, cabeçalho de texto):
  YR MON NINO1+2 ANOM NINO3 ANOM NINO4 ANOM NINO3.4 ANOM
Se a NOAA mudar o formato, o parser FALHA em vez de adivinhar.
"""
from __future__ import annotations

import io
import json
from datetime import datetime, timezone

import pandas as pd

from . import config
from .http import ErroAPI, obter_texto
from .validar import validar_enso

N_COLUNAS = 10
LIMIAR_EVENTO = 0.5  # °C; limiar usual de El Niño (+) e La Niña (-)

# Faixas de intensidade: 0,5 é o limiar e 2,0 ("muito forte") foi confirmado
# em fonte oficial. As demais faixas (1,0 e 1,5) são a convenção usual e
# precisam ser conferidas se forem usadas em algo além de uma etiqueta.
FAIXAS = ((2.0, "muito forte"), (1.5, "forte"), (1.0, "moderado"), (0.5, "fraco"))


def parse_ascii(texto: str) -> pd.DataFrame:
    linhas = []
    for bruta in texto.splitlines():
        partes = bruta.split()
        if not partes or not partes[0].isdigit():
            continue  # cabeçalho ou linha em branco
        if len(partes) != N_COLUNAS:
            raise ErroAPI(
                f"Linha com {len(partes)} colunas (esperado {N_COLUNAS}): '{bruta}'. "
                "O formato do arquivo da NOAA pode ter mudado."
            )
        try:
            ano, mes = int(partes[0]), int(partes[1])
            nino34_temp, nino34_anom = float(partes[8]), float(partes[9])
        except ValueError as exc:
            raise ErroAPI(f"Valor não numérico em '{bruta}': {exc}") from exc
        if not 1 <= mes <= 12:
            raise ErroAPI(f"Mês inválido em '{bruta}'.")
        linhas.append((ano, mes, nino34_temp, nino34_anom))
    if not linhas:
        raise ErroAPI("Nenhuma linha de dados encontrada no arquivo do Niño 3.4.")
    df = pd.DataFrame(linhas, columns=["ano", "mes", "nino34_temp", "nino34_anom"])
    df["data"] = pd.to_datetime(dict(year=df["ano"], month=df["mes"], day=1))
    return df.sort_values("data").reset_index(drop=True)


def classificar(anomalia: float) -> str:
    if pd.isna(anomalia):
        return "sem dado"
    magnitude = abs(anomalia)
    if magnitude < LIMIAR_EVENTO:
        return "neutro"
    fase = "El Niño" if anomalia > 0 else "La Niña"
    for limite, nome in FAIXAS:
        if magnitude >= limite:
            return f"{fase} {nome}"
    return "neutro"  # inalcançável, mas explícito


def enriquecer(df: pd.DataFrame) -> pd.DataFrame:
    df = df.copy()
    # Média dos 3 últimos meses (inclui o mês atual). Só vale com 3 meses seguidos.
    df["nino34_anom_3m"] = df["nino34_anom"].rolling(3, min_periods=3).mean().round(2)
    df["categoria_3m"] = df["nino34_anom_3m"].map(classificar)
    df["data"] = df["data"].dt.strftime("%Y-%m-%d")
    return df[["ano", "mes", "data", "nino34_temp", "nino34_anom", "nino34_anom_3m", "categoria_3m"]]


def montar_json(df: pd.DataFrame, gerado_em: str, meses: int = 120) -> dict:
    ultimo = df.dropna(subset=["nino34_anom_3m"]).iloc[-1]
    recorte = df.tail(meses)
    return {
        "fonte": "NOAA CPC, ERSSTv5, Niño 3.4, anomalia na base 1991-2020",
        "aviso": "Aproximação para visualização. Não é o índice oficial (ONI/RONI).",
        "gerado_em": gerado_em,
        "limiar_c": LIMIAR_EVENTO,
        "ultimo": {
            "data": ultimo["data"][:7],
            "anom_mensal": float(ultimo["nino34_anom"]),
            "anom_3m": float(ultimo["nino34_anom_3m"]),
            "categoria": ultimo["categoria_3m"],
        },
        "serie": [
            {"d": linha.data[:7], "a": float(linha.nino34_anom),
             "a3": None if pd.isna(linha.nino34_anom_3m) else float(linha.nino34_anom_3m)}
            for linha in recorte.itertuples()
        ],
    }


def executar() -> pd.DataFrame:
    config.garantir_pastas()
    print("[enso] baixando Niño 3.4 da NOAA CPC")
    texto = obter_texto(config.URL_NOAA_NINO)
    (config.DATA_RAW / "noaa_nino_mensal.ascii").write_text(texto, encoding="utf-8")

    df = enriquecer(parse_ascii(texto))
    relatorio = validar_enso(df)
    relatorio.imprimir("enso_mensal")
    relatorio.levantar_se_erro()

    df.to_csv(config.DATA_CLEAN / "enso_mensal.csv", index=False, encoding="utf-8")
    gerado_em = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%MZ")
    caminho = config.WEB_DATA / "enso.json"
    caminho.write_text(json.dumps(montar_json(df, gerado_em), ensure_ascii=False, indent=1), encoding="utf-8")
    ult = df.dropna(subset=["nino34_anom_3m"]).iloc[-1]
    print(f"[enso] último mês {ult['data'][:7]}: anomalia {ult['nino34_anom']:+.2f} °C, "
          f"3 meses {ult['nino34_anom_3m']:+.2f} °C ({ult['categoria_3m']})")
    return df


def main(argv=None) -> None:
    executar()


if __name__ == "__main__":
    main()
