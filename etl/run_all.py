"""Roda o ETL completo:  python -m etl.run_all

  python -m etl.run_all                  previsão + grade de vento + grade do Nordeste + El Niño
                                         + pontos do mapa (+ malha dos estados, se faltar)
  python -m etl.run_all --so enso        só uma etapa
  python -m etl.run_all --so previsao,grade
  python -m etl.run_all --sem nordeste   tudo, menos a grade fina do Nordeste (são ~1100 pontos)

Se uma etapa falhar, as outras continuam e o código de saída é 1 no final.
"""
from __future__ import annotations

import argparse
import sys
import traceback

from . import clima_pontos, config, enso, malha_estados, pontos_mapa, vento_grade

ETAPAS = {
    "previsao": lambda: clima_pontos.executar("previsao"),
    "grade": lambda: vento_grade.executar(),
    "nordeste": lambda: vento_grade.executar_nordeste(),
    "enso": lambda: enso.executar(),
    "malha": lambda: malha_estados.executar(),
    "pontos": lambda: pontos_mapa.executar(),
}


def main(argv=None) -> None:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--so", help=f"etapas separadas por vírgula: {', '.join(ETAPAS)}")
    ap.add_argument("--sem", help="etapas a pular quando não se usa --so (separadas por vírgula)")
    args = ap.parse_args(argv)

    if args.so:
        escolhidas = [e.strip() for e in args.so.split(",") if e.strip()]
        desconhecidas = [e for e in escolhidas if e not in ETAPAS]
        if desconhecidas:
            raise SystemExit(f"Etapas desconhecidas: {desconhecidas}. Válidas: {list(ETAPAS)}")
    else:
        escolhidas = ["previsao", "grade", "nordeste", "enso", "pontos"]
        if not (config.WEB_DATA / "estados.geojson").exists():
            escolhidas.append("malha")
        if args.sem:
            pular = [e.strip() for e in args.sem.split(",") if e.strip()]
            desconhecidas = [e for e in pular if e not in ETAPAS]
            if desconhecidas:
                raise SystemExit(f"Etapas desconhecidas em --sem: {desconhecidas}. Válidas: {list(ETAPAS)}")
            escolhidas = [e for e in escolhidas if e not in pular]

    falhas = []
    for nome in escolhidas:
        print(f"\n=== {nome} ===")
        try:
            ETAPAS[nome]()
        except SystemExit:
            raise
        except Exception as exc:  # noqa: BLE001 - uma etapa não derruba as outras
            falhas.append(nome)
            print(f"[ERRO] etapa '{nome}' falhou: {type(exc).__name__}: {exc}")
            traceback.print_exc(limit=3)

    print("\n=== resumo ===")
    for nome in escolhidas:
        print(f"  {nome}: {'FALHOU' if nome in falhas else 'ok'}")
    if falhas:
        sys.exit(1)


if __name__ == "__main__":
    main()
