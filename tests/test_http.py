import pytest
import requests

from etl import http
from etl.http import ErroAPI


class RespostaFalsa:
    def __init__(self, status=200, corpo=None, texto="", headers=None):
        self.status_code = status
        self._corpo = corpo
        self.text = texto
        self.headers = headers or {}

    def json(self):
        if self._corpo is None:
            raise ValueError("sem json")
        return self._corpo


@pytest.fixture(autouse=True)
def sem_espera(monkeypatch):
    esperas = []
    monkeypatch.setattr(http.time, "sleep", lambda s: esperas.append(s))
    return esperas


def _sequencia(monkeypatch, respostas):
    chamadas = []
    itens = list(respostas)

    def falso_get(url, params=None, headers=None, timeout=None):
        chamadas.append(url)
        item = itens.pop(0)
        if isinstance(item, Exception):
            raise item
        return item

    monkeypatch.setattr(http.requests, "get", falso_get)
    return chamadas


def test_sucesso_direto(monkeypatch):
    chamadas = _sequencia(monkeypatch, [RespostaFalsa(200, {"ok": 1})])
    assert http.obter_json("http://x") == {"ok": 1}
    assert len(chamadas) == 1


def test_erro_400_nao_repete_e_mostra_o_motivo(monkeypatch):
    chamadas = _sequencia(monkeypatch, [RespostaFalsa(400, {"error": True, "reason": "variável inválida"})])
    with pytest.raises(ErroAPI, match="variável inválida"):
        http.obter_json("http://x")
    assert len(chamadas) == 1


def test_erro_500_tenta_de_novo_e_consegue(monkeypatch, sem_espera):
    chamadas = _sequencia(monkeypatch, [RespostaFalsa(503), RespostaFalsa(500), RespostaFalsa(200, {"ok": 1})])
    assert http.obter_json("http://x") == {"ok": 1}
    assert len(chamadas) == 3
    assert sem_espera == [2.0, 4.0]          # espera dobra a cada falha


def test_desiste_depois_de_todas_as_tentativas(monkeypatch):
    chamadas = _sequencia(monkeypatch, [RespostaFalsa(503)] * 3)
    with pytest.raises(ErroAPI, match="3 tentativas"):
        http.obter_json("http://x", tentativas=3)
    assert len(chamadas) == 3


def test_falha_de_conexao_tenta_de_novo(monkeypatch):
    chamadas = _sequencia(monkeypatch, [requests.ConnectionError("caiu"), RespostaFalsa(200, {"ok": 1})])
    assert http.obter_json("http://x") == {"ok": 1}
    assert len(chamadas) == 2


def test_429_espera_pelo_menos_30s(monkeypatch, sem_espera):
    _sequencia(monkeypatch, [RespostaFalsa(429, {"reason": "limite"}), RespostaFalsa(200, {"ok": 1})])
    http.obter_json("http://x")
    assert sem_espera[0] >= 30


def test_resposta_200_que_nao_e_json(monkeypatch):
    _sequencia(monkeypatch, [RespostaFalsa(200, None, "<html>")])
    with pytest.raises(ErroAPI, match="JSON"):
        http.obter_json("http://x")


def test_obter_texto(monkeypatch):
    _sequencia(monkeypatch, [RespostaFalsa(200, None, "linha 1\nlinha 2")])
    assert http.obter_texto("http://x") == "linha 1\nlinha 2"
