import numpy as np
import pytest

from etl.vento import componentes_uv, velocidade_direcao


@pytest.mark.parametrize(
    "direcao, u_esperado, v_esperado",
    [
        (0, 0, -10),     # vindo do norte  -> sopra para o sul
        (90, -10, 0),    # vindo do leste  -> sopra para o oeste
        (180, 0, 10),    # vindo do sul    -> sopra para o norte
        (270, 10, 0),    # vindo do oeste  -> sopra para o leste
    ],
)
def test_direcoes_cardeais(direcao, u_esperado, v_esperado):
    u, v = componentes_uv(10.0, direcao)
    assert u == pytest.approx(u_esperado, abs=1e-9)
    assert v == pytest.approx(v_esperado, abs=1e-9)


def test_diagonal_nordeste():
    # Vindo do nordeste (45°) sopra para sudoeste: u<0 e v<0, de mesmo módulo.
    u, v = componentes_uv(10.0, 45)
    assert u < 0 and v < 0
    assert u == pytest.approx(v)


@pytest.mark.parametrize("velocidade", [0.5, 5.0, 12.3, 30.0])
@pytest.mark.parametrize("direcao", [10, 45, 90, 135, 225, 270, 315, 359])
def test_ida_e_volta(velocidade, direcao):
    u, v = componentes_uv(velocidade, direcao)
    vel, dire = velocidade_direcao(u, v)
    assert vel == pytest.approx(velocidade)
    assert dire == pytest.approx(direcao)


def test_vento_calmo_nao_tem_direcao():
    vel, dire = velocidade_direcao(0.0, 0.0)
    assert vel == 0
    assert np.isnan(dire)


def test_vetorizado_e_nan_se_propaga():
    u, v = componentes_uv(np.array([1.0, np.nan, 3.0]), np.array([0.0, 90.0, 180.0]))
    assert u.shape == v.shape == (3,)
    assert np.isnan(u[1]) and np.isnan(v[1])
    assert v[2] == pytest.approx(3.0)
