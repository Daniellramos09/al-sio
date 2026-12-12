"""Validações dos dados tratados.

Cada função devolve um `Relatorio` com ERROS (bloqueiam a gravação) e AVISOS
(só informam). A ideia é que o ETL nunca grave dado quebrado em silêncio, e
que dê para conferir o mesmo tratamento depois no Power BI (docs/VERIFICACAO_PYTHON.md).
"""
from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np
import pandas as pd

# Faixas físicas plausíveis por hora. Valores fora disto indicam erro de unidade
# ou de leitura, não "clima extremo".
FAIXAS_VALIDAS = {
    "temperatura_c": (-10.0, 50.0),
    "chuva_mm": (0.0, 300.0),
    "nuvens_pct": (0.0, 100.0),
    "radiacao_wm2": (0.0, 1500.0),
    "vento_ms": (0.0, 60.0),
    "vento_dir_graus": (0.0, 360.0),
}
LIMITE_NULOS = 0.05          # mais de 5% de nulos numa coluna vira erro
LIMITE_NULOS_GRADE = 0.02
TOLERANCIA_UV = 0.03         # m/s; u e v foram arredondados a 2 casas


class ErroValidacao(RuntimeError):
    pass


@dataclass
class Relatorio:
    erros: list[str] = field(default_factory=list)
    avisos: list[str] = field(default_factory=list)

    @property
    def ok(self) -> bool:
        return not self.erros

    def erro(self, msg: str) -> None:
        self.erros.append(msg)

    def aviso(self, msg: str) -> None:
        self.avisos.append(msg)

    def imprimir(self, nome: str) -> None:
        estado = "OK" if self.ok else "FALHOU"
        print(f"[validar] {nome}: {estado} ({len(self.erros)} erros, {len(self.avisos)} avisos)")
        for e in self.erros:
            print(f"   ERRO:  {e}")
        for a in self.avisos:
            print(f"   aviso: {a}")

    def levantar_se_erro(self) -> None:
        if self.erros:
            raise ErroValidacao("; ".join(self.erros))


# --------------------------------------------------------------- clima por ponto
COLUNAS_OBRIGATORIAS = [
    "ponto_id", "tempo_utc", "fonte", "temperatura_c", "chuva_mm", "nuvens_pct",
    "radiacao_wm2", "vento_ms", "vento_dir_graus", "u_ms", "v_ms",
]


def validar_clima_pontos(df: pd.DataFrame) -> Relatorio:
    r = Relatorio()
    ausentes = [c for c in COLUNAS_OBRIGATORIAS if c not in df.columns]
    if ausentes:
        r.erro(f"colunas ausentes: {ausentes}")
        return r
    if df.empty:
        r.erro("tabela vazia")
        return r

    # 1) duplicatas
    dup = df.duplicated(subset=["ponto_id", "tempo_utc", "fonte"]).sum()
    if dup:
        r.erro(f"{dup} linhas duplicadas por (ponto, hora, fonte)")

    # 2) nulos
    for coluna in FAIXAS_VALIDAS:
        fracao = df[coluna].isna().mean()
        if fracao > LIMITE_NULOS:
            r.erro(f"{coluna}: {fracao:.1%} de nulos (limite {LIMITE_NULOS:.0%})")
        elif fracao > 0:
            r.aviso(f"{coluna}: {fracao:.1%} de nulos")

    # 3) faixas físicas
    for coluna, (minimo, maximo) in FAIXAS_VALIDAS.items():
        serie = df[coluna].dropna()
        fora = ((serie < minimo) | (serie > maximo)).sum()
        if fora:
            r.erro(f"{coluna}: {fora} valores fora de [{minimo}, {maximo}] "
                   f"(min {serie.min()}, max {serie.max()})")

    # 4) coerência u/v x velocidade (confere a conversão de direção)
    completo = df.dropna(subset=["vento_ms", "u_ms", "v_ms"])
    if not completo.empty:
        diferenca = (np.hypot(completo["u_ms"], completo["v_ms"]) - completo["vento_ms"]).abs()
        ruim = (diferenca > TOLERANCIA_UV).sum()
        if ruim:
            r.erro(f"{ruim} linhas em que sqrt(u²+v²) difere da velocidade (> {TOLERANCIA_UV} m/s)")

    # 5) horas faltando dentro de cada (ponto, fonte)
    tempo = pd.to_datetime(df["tempo_utc"], utc=True, errors="coerce")
    if tempo.isna().any():
        r.erro(f"{int(tempo.isna().sum())} valores de tempo_utc não reconhecidos")
    else:
        ordenado = df.assign(_t=tempo).sort_values(["ponto_id", "fonte", "_t"])
        passos = ordenado.groupby(["ponto_id", "fonte"])["_t"].diff().dropna()
        buracos = (passos > pd.Timedelta(hours=1)).sum()
        if buracos:
            r.aviso(f"{buracos} buracos de mais de 1 h entre registros "
                    "(normal se você juntou períodos separados)")
    return r


# --------------------------------------------------------------- grade de vento
def validar_grade(obj: dict) -> Relatorio:
    r = Relatorio()
    try:
        g = obj["grade"]
        n_pontos = int(g["n_lat"]) * int(g["n_lon"])
        horas, u, v, chuva = obj["horas"], obj["u"], obj["v"], obj["chuva_mm"]
    except (KeyError, TypeError, ValueError) as exc:
        r.erro(f"estrutura incompleta: {exc}")
        return r

    if not horas:
        r.erro("nenhuma hora no arquivo")
        return r
    for nome, matriz in (("u", u), ("v", v), ("chuva_mm", chuva)):
        if len(matriz) != len(horas):
            r.erro(f"{nome}: {len(matriz)} horas, mas 'horas' tem {len(horas)}")
            continue
        tamanhos = {len(linha) for linha in matriz}
        if tamanhos != {n_pontos}:
            r.erro(f"{nome}: tamanho por hora {sorted(tamanhos)}, esperado {n_pontos}")

    if r.erros:
        return r

    ts = pd.to_datetime(horas, utc=True)
    if not (ts.to_series().diff().dropna() == pd.Timedelta(hours=1)).all():
        r.erro("as horas não são consecutivas de 1 em 1 hora")

    u_arr = np.array(u, dtype=float)   # None vira NaN
    v_arr = np.array(v, dtype=float)
    ch_arr = np.array(chuva, dtype=float)
    nulos = np.isnan(u_arr) | np.isnan(v_arr)
    fracao = nulos.mean()
    if fracao > LIMITE_NULOS_GRADE:
        r.erro(f"{fracao:.1%} dos pontos de vento sem dado (limite {LIMITE_NULOS_GRADE:.0%})")
    elif fracao > 0:
        r.aviso(f"{fracao:.1%} dos pontos de vento sem dado")

    vel = np.hypot(u_arr, v_arr)
    if np.nanmax(vel) > FAIXAS_VALIDAS["vento_ms"][1]:
        r.erro(f"vento máximo {np.nanmax(vel):.1f} m/s passa de {FAIXAS_VALIDAS['vento_ms'][1]} m/s")
    if np.nanmin(ch_arr) < 0 or np.nanmax(ch_arr) > FAIXAS_VALIDAS["chuva_mm"][1]:
        r.erro("chuva fora de [0, 300] mm")
    return r


# --------------------------------------------------------------- ENSO
def validar_enso(df: pd.DataFrame) -> Relatorio:
    r = Relatorio()
    if df.empty:
        r.erro("tabela vazia")
        return r
    if df.duplicated(subset=["ano", "mes"]).any():
        r.erro("meses duplicados")
    datas = pd.to_datetime(df["data"])
    saltos = (datas.diff().dropna().dt.days > 31).sum()
    if saltos:
        r.erro(f"{saltos} meses faltando na série")
    if df["nino34_anom"].abs().max() > 5:
        r.erro("anomalia do Niño 3.4 acima de 5 °C em módulo (implausível)")
    if not df["nino34_temp"].between(15, 35).all():
        r.erro("temperatura do Niño 3.4 fora de 15 a 35 °C")
    if df["nino34_anom_3m"].isna().sum() > 2:
        r.aviso("mais de 2 meses sem média de 3 meses")
    return r
