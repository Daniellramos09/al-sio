# Como verificar o tratamento dos dados

A ideia: **o mesmo dado tratado precisa dar o mesmo resultado em três lugares** (Python, Power BI e o site). Se um deles discordar, o tratamento tem um erro, e é melhor descobrir agora do que depois de publicar.

## Camada 1: validação automática (já roda sozinha)

Todo `python -m etl.run_all` passa pelas regras de `etl/validar.py` **antes** de gravar qualquer arquivo. Se uma regra de ERRO falhar, o arquivo não é gravado.

| Regra | Vira erro quando |
|---|---|
| Duplicatas | existe mais de uma linha para o mesmo (ponto, hora, fonte) |
| Nulos | mais de 5% de uma coluna está vazia (2% na grade do mapa) |
| Faixas físicas | temperatura fora de -10 a 50 °C, vento acima de 60 m/s, chuva acima de 300 mm/h etc. |
| Coerência u/v | `sqrt(u² + v²)` difere da velocidade do vento (acusa erro na conversão de direção ou de unidade) |
| Grade | tamanhos incoerentes, horas que não são de 1 em 1 hora |
| El Niño | meses faltando, anomalia acima de 5 °C |

Buracos de horas e poucos nulos viram **aviso**, não erro.

## Camada 2: testes (`pytest`)

```powershell
pytest
```

Eles provam a lógica com dados fabricados: conversão de vento nas quatro direções cardeais, ordem dos pontos da grade, regras de validação, mesclagem sem duplicar, formato dos JSON que o site lê. **Não provam que as APIs reais respondem como o código espera.** Quem faz essa prova é `python -m etl.diagnostico`.

Conta de cabeça para confiar na conversão (vento "vindo de" uma direção):

| Direção (de onde vem) | Velocidade | u (leste+) | v (norte+) |
|---|---|---|---|
| 0° (norte) | 10 | 0 | **-10** (sopra para o sul) |
| 90° (leste) | 10 | **-10** (sopra para o oeste) | 0 |
| 180° (sul) | 10 | 0 | **+10** |
| 270° (oeste) | 10 | **+10** | 0 |

Esses mesmos quatro casos são testados em Python (`tests/test_vento.py`) e em JavaScript (`web/tests/campo.test.js`).

## Camada 3: conferência cruzada com o Power BI

1. Rode o resumo por ponto:

   ```powershell
   python -m etl.resumo
   ```

   Ele mostra, por ponto: linhas, primeira e última hora, vento médio, vento máximo, chuva total e nulos.

2. No Power BI, monte uma tabela com `ponto_id` e as medidas (ver `powerbi/README.md`): **Horas de dado**, **Vento médio (m/s)**, **Vento máximo (m/s)**, **Chuva acumulada (mm)**.

3. Compare. Preencha uma tabela assim para pelo menos 3 pontos:

   | Ponto | Linhas (Python) | Linhas (Power BI) | Vento médio (Python) | Vento médio (Power BI) | Chuva total (Python) | Chuva total (Power BI) | Bate? |
   |---|---|---|---|---|---|---|---|
   | fortaleza | | | | | | | |
   | osorio | | | | | | | |
   | sao_paulo | | | | | | | |

   Diferença esperada: só arredondamento (a terceira casa decimal do vento médio). Qualquer outra diferença é pista de erro. Os suspeitos de sempre:

   - **Separador decimal:** o Power BI em português pode ler `5.23` como texto ou como `523`. Defina a cultura `en-US` ao converter os tipos.
   - **Fuso horário:** `tempo_utc` está em UTC e `tempo_local` em Brasília (UTC-3). Somar "por dia" usando a coluna errada muda os totais.
   - **Linhas duplicadas por juntar arquivos:** o ETL evita duplicatas, mas copiar o CSV para outra pasta e carregar os dois duplica tudo.

## Conferir um ponto à mão no Python

```python
import pandas as pd

df = pd.read_csv("data/clean/clima_pontos_hora.csv")
p = df[df["ponto_id"] == "fortaleza"]

print(len(p), "linhas")
print("vento médio:", round(p["vento_ms"].mean(), 3), "m/s")
print("chuva total:", round(p["chuva_mm"].sum(), 2), "mm")
print(p[["tempo_utc", "tempo_local", "vento_ms", "vento_dir_graus", "u_ms", "v_ms"]].head())
```

Olhe o `tempo_utc` contra o `tempo_local`: a diferença tem que ser de 3 horas.

## Próximas verificações (ainda não feitas)

- Comparar o vento previsto com o medido por uma estação do INMET perto de um dos pontos, em alguns dias. Serve para ter noção de quanto o modelo erra naquela região.
- Quando entrarem preços da B3 e PLD da CCEE, repetir este roteiro: validação automática, teste da lógica e conferência cruzada com o Power BI.
