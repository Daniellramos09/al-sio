"""Chamadas HTTP com tempo limite, novas tentativas e erros legíveis."""
from __future__ import annotations

import os
import time

import requests

CABECALHOS = {
    "User-Agent": os.getenv("CLIMA_USER_AGENT", "Alisio/0.1 (projeto educacional)"),
}


class ErroAPI(RuntimeError):
    """Erro vindo de uma fonte de dados (resposta inválida, recusa, limite)."""


def _mensagem_erro(resposta: requests.Response) -> str:
    # O Open-Meteo devolve {"error": true, "reason": "..."} com status 400.
    try:
        corpo = resposta.json()
        if isinstance(corpo, dict) and corpo.get("reason"):
            return f"HTTP {resposta.status_code}: {corpo['reason']}"
    except ValueError:
        pass
    return f"HTTP {resposta.status_code}: {resposta.text[:200]}"


def _requisitar(url: str, params: dict | None, tentativas: int, timeout: float,
                espera_base: float) -> requests.Response:
    ultimo_erro = "sem resposta"
    for n in range(1, tentativas + 1):
        espera = espera_base * (2 ** (n - 1))
        try:
            resposta = requests.get(url, params=params, headers=CABECALHOS, timeout=timeout)
        except (requests.ConnectionError, requests.Timeout) as exc:
            ultimo_erro = f"{type(exc).__name__}: {exc}"
        else:
            if resposta.status_code == 200:
                return resposta
            if resposta.status_code in (429, 500, 502, 503, 504):
                ultimo_erro = _mensagem_erro(resposta)
                if resposta.status_code == 429:
                    # Limite de uso: esperar mais antes de tentar de novo.
                    try:
                        espera = max(float(resposta.headers.get("Retry-After", 0)), 30.0)
                    except ValueError:
                        espera = 30.0
            else:
                # 4xx (exceto 429): repetir não adianta, o pedido está errado.
                raise ErroAPI(_mensagem_erro(resposta))
        if n < tentativas:
            time.sleep(espera)
    raise ErroAPI(f"Falha após {tentativas} tentativas em {url}: {ultimo_erro}")


def obter_json(url: str, params: dict | None = None, *, tentativas: int = 4,
               timeout: float = 60.0, espera_base: float = 2.0):
    resposta = _requisitar(url, params, tentativas, timeout, espera_base)
    try:
        return resposta.json()
    except ValueError as exc:
        raise ErroAPI(f"A resposta de {url} não é JSON válido: {exc}") from exc


def obter_texto(url: str, params: dict | None = None, *, tentativas: int = 4,
                timeout: float = 60.0, espera_base: float = 2.0) -> str:
    return _requisitar(url, params, tentativas, timeout, espera_base).text
