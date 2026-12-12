import pytest

from etl import enso
from etl.http import ErroAPI

# Formato ASSUMIDO a partir da descrição do arquivo da NOAA (10 colunas).
# Quem confirma que o arquivo real é assim é `python -m etl.diagnostico`.
AMOSTRA = """ YR MON  NINO1+2  ANOM   NINO3  ANOM   NINO4  ANOM NINO3.4  ANOM
2026   1   24.10  0.20   25.40  0.10   28.50  0.30   26.80  0.00
2026   2   25.00  0.40   26.00  0.30   28.60  0.40   27.00  0.50
2026   3   25.90  0.60   26.50  0.80   28.70  0.70   27.30  1.00
2026   4   26.20  0.90   27.10  1.30   28.90  1.00   27.90  1.50
2026   5   26.50  1.10   27.50  1.60   29.10  1.30   28.40  2.00
"""


def test_parse_le_apenas_nino34():
    df = enso.parse_ascii(AMOSTRA)
    assert len(df) == 5
    assert df["nino34_anom"].tolist() == [0.0, 0.5, 1.0, 1.5, 2.0]
    assert df["nino34_temp"].iloc[-1] == 28.40
    assert df["ano"].iloc[0] == 2026 and df["mes"].iloc[0] == 1


def test_parse_falha_se_o_numero_de_colunas_mudar():
    ruim = AMOSTRA + "2026   6   24.00  0.10   25.00\n"
    with pytest.raises(ErroAPI, match="colunas"):
        enso.parse_ascii(ruim)


def test_parse_falha_sem_dados():
    with pytest.raises(ErroAPI):
        enso.parse_ascii("cabeçalho apenas\n")


def test_parse_falha_com_mes_invalido():
    with pytest.raises(ErroAPI):
        enso.parse_ascii("2026 13 1 1 1 1 1 1 27.0 0.5\n")


@pytest.mark.parametrize(
    "anomalia, esperado",
    [
        (0.0, "neutro"), (0.49, "neutro"), (-0.49, "neutro"),
        (0.5, "El Niño fraco"), (0.99, "El Niño fraco"),
        (1.0, "El Niño moderado"), (1.5, "El Niño forte"),
        (2.0, "El Niño muito forte"), (2.5, "El Niño muito forte"),
        (-0.5, "La Niña fraco"), (-1.2, "La Niña moderado"), (-2.1, "La Niña muito forte"),
    ],
)
def test_classificacao(anomalia, esperado):
    assert enso.classificar(anomalia) == esperado


def test_media_de_3_meses_exige_3_meses():
    df = enso.enriquecer(enso.parse_ascii(AMOSTRA))
    assert df["nino34_anom_3m"].isna().tolist() == [True, True, False, False, False]
    assert df["nino34_anom_3m"].iloc[2] == pytest.approx(0.5)    # (0.0+0.5+1.0)/3
    assert df["nino34_anom_3m"].iloc[4] == pytest.approx(1.5)    # (1.0+1.5+2.0)/3
    assert df["categoria_3m"].iloc[4] == "El Niño forte"


def test_json_tem_ultimo_valor_e_aviso():
    df = enso.enriquecer(enso.parse_ascii(AMOSTRA))
    obj = enso.montar_json(df, "2026-12-11T00:00Z")
    assert obj["ultimo"]["data"] == "2026-05"
    assert obj["ultimo"]["anom_3m"] == pytest.approx(1.5)
    assert "não é o índice oficial" in obj["aviso"].lower()
    assert obj["serie"][0]["a3"] is None and obj["serie"][-1]["a3"] == pytest.approx(1.5)
