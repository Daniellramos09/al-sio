"""Grade de vento e chuva para a animação -> web/public/data/vento_grade.json

O front-end lê só este JSON (a Vercel não roda Python). Esquema:

  grade       limites e passo; pontos em ordem linha-maior, NORTE->SUL, OESTE->LESTE
  horas       lista de horas UTC ("AAAA-MM-DDTHH:MM")
  u, v        [hora][ponto] em m/s (u>0 para leste, v>0 para norte); null = faltou dado
  chuva_mm    [hora][ponto] em mm (soma da hora anterior, conforme a API)
"""
from __future__ import annotations

import argparse
import json
from datetime import datetime, timedelta, timezone

import numpy as np

from . import config
from .http import ErroAPI, obter_json
from .validar import validar_grade
from .vento import componentes_uv


def lotes(sequencia, tamanho: int):
    for i in range(0, len(sequencia), tamanho):
        yield sequencia[i:i + tamanho]


def montar_params(pares, altura: int, dias: int) -> dict:
    return {
        "latitude": ",".join(str(lat) for lat, _ in pares),
        "longitude": ",".join(str(lon) for _, lon in pares),
        "hourly": f"wind_speed_{altura}m,wind_direction_{altura}m,precipitation",
        "wind_speed_unit": "ms",
        "forecast_days": dias,
    }


def parse_lote(resposta, pares, altura: int):
    """Resposta do Open-Meteo -> (horas, vel[P][H], dir[P][H], chuva[P][H])."""
    itens = resposta if isinstance(resposta, list) else [resposta]
    if len(itens) != len(pares):
        raise ErroAPI(f"Pedi {len(pares)} pontos e vieram {len(itens)}.")
    col_vel, col_dir = f"wind_speed_{altura}m", f"wind_direction_{altura}m"
    horas, vel, direcao, chuva = None, [], [], []
    for (lat, lon), item in zip(pares, itens):
        h = item.get("hourly")
        if not h or any(c not in h for c in ("time", col_vel, col_dir, "precipitation")):
            raise ErroAPI(f"Resposta sem as variáveis esperadas para ({lat}, {lon}): {str(item)[:200]}")
        unidade = (item.get("hourly_units") or {}).get(col_vel)
        if unidade is not None and unidade != "m/s":
            raise ErroAPI(f"Unidade do vento inesperada: '{unidade}' (esperado 'm/s').")
        if horas is None:
            horas = list(h["time"])
        elif list(h["time"]) != horas:
            raise ErroAPI("Os pontos de um mesmo lote voltaram com eixos de tempo diferentes.")
        vel.append(np.array(h[col_vel], dtype=float))      # None vira NaN
        direcao.append(np.array(h[col_dir], dtype=float))
        chuva.append(np.array(h["precipitation"], dtype=float))
    return horas, np.array(vel), np.array(direcao), np.array(chuva)


ARQUIVO_BASE = "vento_grade.json"
ARQUIVO_NORDESTE = "vento_grade_nordeste.json"


def selecionar_janela(horas: list[str], agora_utc: datetime, quantidade: int,
                      inicio_hora: str | None = None) -> slice:
    """Primeira hora >= hora cheia atual (ou >= `inicio_hora`, se dada), até `quantidade` horas."""
    corte = inicio_hora or agora_utc.strftime("%Y-%m-%dT%H:00")
    inicio = next((i for i, h in enumerate(horas) if h >= corte), None)
    if inicio is None:
        raise ErroAPI("A API não devolveu nenhuma hora a partir de agora.")
    return slice(inicio, inicio + quantidade)


def _lista(matriz: np.ndarray) -> list:
    """matriz[ponto][hora] -> lista[hora][ponto], com NaN virando null."""
    por_hora = np.round(matriz.T, 2)
    return [[None if np.isnan(x) else float(x) for x in linha] for linha in por_hora]


def montar_json(grade, altura: int, horas, vel, direcao, chuva, gerado_em: str,
                regiao: str | None = None) -> dict:
    u, v = componentes_uv(vel, direcao)
    saida = {
        "fonte": "Open-Meteo (open-meteo.com), CC BY 4.0, uso não comercial",
        "gerado_em": gerado_em,
        "altura_vento_m": altura,
        "convencao": "u>0 vento para leste, v>0 vento para norte; direção meteorológica = de onde vem",
        "unidades": {"u": "m/s", "v": "m/s", "chuva_mm": "mm na hora anterior"},
        "grade": grade.como_dict(),
        "horas": list(horas),
        "u": _lista(u),
        "v": _lista(v),
        "chuva_mm": _lista(chuva),
    }
    if regiao:
        saida["regiao"] = regiao
    return saida


def baixar_campos(grade, altura: int, dias: int = 3):
    pares = grade.pontos()
    horas, vels, dirs, chuvas = None, [], [], []
    for n, lote in enumerate(lotes(pares, config.PONTOS_POR_CHAMADA), start=1):
        print(f"[vento_grade] lote {n}: {len(lote)} pontos")
        resposta = obter_json(config.URL_PREVISAO, montar_params(lote, altura, dias))
        h, vel, direcao, chuva = parse_lote(resposta, lote, altura)
        if horas is None:
            horas = h
        elif h != horas:
            raise ErroAPI("Lotes diferentes voltaram com eixos de tempo diferentes.")
        vels.append(vel)
        dirs.append(direcao)
        chuvas.append(chuva)
    return horas, np.vstack(vels), np.vstack(dirs), np.vstack(chuvas)


def _inicio_do_arquivo_base(agora: datetime) -> str | None:
    """Hora em que a janela do arquivo da grade principal começa, se ele for recente.

    A grade do Nordeste usa a mesma janela, para o site conseguir juntar as duas
    (ele recusa juntar grades com horas diferentes).
    """
    try:
        texto = (config.WEB_DATA / ARQUIVO_BASE).read_text(encoding="utf-8")
        primeira = json.loads(texto)["horas"][0]
        inicio = datetime.strptime(primeira, "%Y-%m-%dT%H:%M").replace(tzinfo=timezone.utc)
    except (OSError, ValueError, KeyError, IndexError, TypeError):
        return None
    if timedelta(0) <= agora - inicio < timedelta(hours=6):
        return primeira
    return None


def executar(horas_janela: int = config.HORAS_JANELA, grade=None, arquivo: str = ARQUIVO_BASE,
             regiao: str | None = None, alinhar_com_base: bool = False) -> dict:
    config.garantir_pastas()
    grade = grade or config.GRADE
    altura = config.ALTURA_VENTO_M
    rotulo = f"vento_grade{'_' + regiao.lower() if regiao else ''}"
    print(f"[{rotulo}] grade {grade.n_lat}x{grade.n_lon} = {grade.n_lat * grade.n_lon} pontos, "
          f"passo {grade.passo}°, vento a {altura} m")
    agora = datetime.now(timezone.utc)
    horas, vel, direcao, chuva = baixar_campos(grade, altura)
    inicio = _inicio_do_arquivo_base(agora) if alinhar_com_base else None
    janela = selecionar_janela(horas, agora, horas_janela, inicio)
    horas_j = horas[janela]
    saida = montar_json(
        grade, altura, horas_j, vel[:, janela], direcao[:, janela], chuva[:, janela],
        agora.strftime("%Y-%m-%dT%H:%MZ"), regiao,
    )

    relatorio = validar_grade(saida)
    relatorio.imprimir(rotulo)
    relatorio.levantar_se_erro()

    caminho = config.WEB_DATA / arquivo
    caminho.write_text(json.dumps(saida, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"[{rotulo}] gravado {caminho} ({caminho.stat().st_size / 1024:.0f} KB, {len(horas_j)} horas)")
    return saida


def executar_nordeste(horas_janela: int = config.HORAS_JANELA) -> dict:
    """Grade fina sobre o Nordeste -> web/public/data/vento_grade_nordeste.json"""
    return executar(horas_janela, grade=config.GRADE_NORDESTE, arquivo=ARQUIVO_NORDESTE,
                    regiao="Nordeste", alinhar_com_base=True)


def main(argv=None) -> None:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--horas", type=int, default=config.HORAS_JANELA)
    ap.add_argument("--nordeste", action="store_true", help="grade fina do Nordeste em vez da grade do Brasil")
    args = ap.parse_args(argv)
    if args.nordeste:
        executar_nordeste(args.horas)
    else:
        executar(args.horas)


if __name__ == "__main__":
    main()
