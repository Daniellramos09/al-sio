"""Conversões de vento.

Convenção meteorológica: a DIREÇÃO é de onde o vento VEM (0° = vindo do norte,
90° = vindo do leste). Já os componentes u e v seguem a convenção de campo:

  u > 0  vento soprando PARA o leste
  v > 0  vento soprando PARA o norte

  u = -velocidade * sin(direção)
  v = -velocidade * cos(direção)

O front-end usa exatamente os mesmos u e v para mover as partículas.
"""
from __future__ import annotations

import numpy as np


def componentes_uv(velocidade, direcao_graus):
    """(velocidade, direção de origem em graus) -> (u, v), mesma unidade da velocidade."""
    vel = np.asarray(velocidade, dtype=float)
    rad = np.deg2rad(np.asarray(direcao_graus, dtype=float))
    return -vel * np.sin(rad), -vel * np.cos(rad)


def velocidade_direcao(u, v):
    """(u, v) -> (velocidade, direção de origem em graus, 0 a 360).

    Com vento calmo (velocidade ~0) a direção não existe e volta NaN.
    """
    u = np.asarray(u, dtype=float)
    v = np.asarray(v, dtype=float)
    vel = np.hypot(u, v)
    direcao = (np.degrees(np.arctan2(-u, -v)) + 360.0) % 360.0
    direcao = np.where(vel < 1e-9, np.nan, direcao)
    return vel, direcao
