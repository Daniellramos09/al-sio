import numpy as np
import pandas as pd

from etl import clima_pontos as cp
from etl import enso
from etl.validar import validar_clima_pontos, validar_enso
from tests.conftest import horas_iso, item_fake


def _df_bom(dois_pontos, n=24):
    resposta = [item_fake(p.lat, p.lon, horas_iso(n), 120, vel=6.0, direcao=45.0) for p in dois_pontos]
    return cp.finalizar(cp.parse_resposta(resposta, dois_pontos, 120, "t", "x"))


def test_tabela_boa_passa(dois_pontos):
    r = validar_clima_pontos(_df_bom(dois_pontos))
    assert r.ok and not r.avisos


def test_detecta_duplicatas(dois_pontos):
    df = _df_bom(dois_pontos)
    df = pd.concat([df, df.iloc[:3]], ignore_index=True)
    assert any("duplicadas" in e for e in validar_clima_pontos(df).erros)


def test_detecta_vento_fora_da_faixa(dois_pontos):
    df = _df_bom(dois_pontos)
    df.loc[5, "vento_ms"] = 99.0
    assert any("vento_ms" in e for e in validar_clima_pontos(df).erros)


def test_detecta_unidade_trocada_por_kmh(dois_pontos):
    """Se vento vier em km/h e for lido como m/s, passa de 60 em rajadas fortes ou fica incoerente com u/v."""
    df = _df_bom(dois_pontos)
    df["vento_ms"] = df["vento_ms"] * 3.6   # u e v continuam em m/s
    assert any("sqrt(u" in e for e in validar_clima_pontos(df).erros)


def test_detecta_excesso_de_nulos(dois_pontos):
    df = _df_bom(dois_pontos)
    df.loc[df.index[:10], "chuva_mm"] = np.nan   # 10 de 48 = 20%
    assert any("chuva_mm" in e and "nulos" in e for e in validar_clima_pontos(df).erros)


def test_poucos_nulos_viram_aviso(dois_pontos):
    df = _df_bom(dois_pontos, n=100)
    df.loc[df.index[0], "nuvens_pct"] = np.nan   # 1 de 200
    r = validar_clima_pontos(df)
    assert r.ok and any("nuvens_pct" in a for a in r.avisos)


def test_detecta_buraco_de_horas(dois_pontos):
    df = _df_bom(dois_pontos)
    df = df.drop(index=df.index[[3, 4]]).reset_index(drop=True)
    r = validar_clima_pontos(df)
    assert any("buracos" in a for a in r.avisos)


def test_colunas_ausentes(dois_pontos):
    df = _df_bom(dois_pontos).drop(columns=["vento_ms"])
    assert any("colunas ausentes" in e for e in validar_clima_pontos(df).erros)


def test_tabela_vazia():
    assert not validar_clima_pontos(pd.DataFrame(columns=cp.COLUNAS_SAIDA)).ok


# ----- ENSO
def _enso_df(anomalias):
    linhas = ["YR MON NINO1+2 ANOM NINO3 ANOM NINO4 ANOM NINO3.4 ANOM"]
    for i, a in enumerate(anomalias):
        ano, mes = 2026 + (i // 12), i % 12 + 1
        linhas.append(f"{ano} {mes:2d} 24.00 0.10 25.00 0.20 28.00 0.30 {27.0 + a:.2f} {a:.2f}")
    return enso.enriquecer(enso.parse_ascii("\n".join(linhas)))


def test_enso_valido():
    assert validar_enso(_enso_df([0.1, 0.6, 1.2, 1.9, 2.4])).ok


def test_enso_mes_faltando():
    df = _enso_df([0.1, 0.6, 1.2, 1.9, 2.4]).drop(index=2).reset_index(drop=True)
    assert any("faltando" in e for e in validar_enso(df).erros)


def test_enso_anomalia_implausivel():
    assert not validar_enso(_enso_df([0.1, 0.6, 9.0, 1.9, 2.4])).ok
