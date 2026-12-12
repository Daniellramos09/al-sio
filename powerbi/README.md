# Power BI

> **Nada aqui foi testado no Power BI Desktop.** Os passos e as fórmulas abaixo foram escritos a partir da documentação. Se algo der erro, copie a mensagem e envie para ajustar.

O Power BI lê os **CSV tratados** em `data/clean/`. Ele não baixa nada da internet: primeiro o ETL em Python gera os arquivos, depois o Power BI atualiza a partir deles.

```
Python (ETL)  ->  data/clean/*.csv  ->  Power BI Desktop  ->  relatório (.pbix)
```

## Arquivos

| Arquivo | Uma linha é | Uso |
|---|---|---|
| `clima_pontos_hora.csv` | um ponto em uma hora | tabela fato do clima |
| `enso_mensal.csv` | um mês | anomalia do Niño 3.4 e categoria |

## 1. Parâmetro com a pasta dos dados

Em **Transformar dados > Gerenciar parâmetros > Novo**: nome `PastaDados`, tipo Texto, valor por exemplo `C:\Users\danie\Projetos\projetoClima\data\clean`. Assim, se a pasta mudar de lugar, você troca em um só ponto.

## 2. Carregar o clima por hora

Em **Nova fonte > Consulta em branco > Editor avançado**, cole:

```
let
    Origem = Csv.Document(
        File.Contents(PastaDados & "\clima_pontos_hora.csv"),
        [Delimiter = ",", Encoding = 65001, QuoteStyle = QuoteStyle.Csv]
    ),
    Cabecalho = Table.PromoteHeaders(Origem, [PromoteAllScalars = true]),
    Tipos = Table.TransformColumnTypes(
        Cabecalho,
        {
            {"ponto_id", type text}, {"nome", type text}, {"uf", type text},
            {"submercado", type text}, {"tipo", type text},
            {"lat", type number}, {"lon", type number},
            {"tempo_utc", type datetimezone}, {"tempo_local", type datetime},
            {"temperatura_c", type number}, {"chuva_mm", type number},
            {"nuvens_pct", type number}, {"radiacao_wm2", type number},
            {"vento_ms", type number}, {"vento_dir_graus", type number},
            {"vento_altura_m", Int64.Type},
            {"u_ms", type number}, {"v_ms", type number},
            {"fonte", type text}, {"baixado_em_utc", type datetimezone}
        },
        "en-US"
    )
in
    Tipos
```

Dê o nome `fato_clima_hora` à consulta. O `"en-US"` no final é o que evita o problema de ponto/vírgula decimal num Power BI em português.

Se `tempo_utc` der erro de tipo, troque `type datetimezone` por `type text` nessa coluna e use só `tempo_local` (que é uma data e hora comum, em horário de Brasília).

Faça o mesmo para `enso_mensal.csv` (consulta `fato_enso_mensal`), com as colunas `ano`, `mes` (inteiros), `data` (data), `nino34_temp`, `nino34_anom`, `nino34_anom_3m` (números) e `categoria_3m` (texto).

## 3. Tabelas de apoio (modelo em estrela)

- **`dim_ponto`**: referencie `fato_clima_hora`, mantenha só `ponto_id`, `nome`, `uf`, `submercado`, `tipo`, `lat`, `lon` e use **Remover duplicatas** em `ponto_id`.
- **`dim_calendario`** (em DAX, na aba Modelagem > Nova tabela):

  ```
  dim_calendario = CALENDAR ( DATE ( 2026, 1, 1 ), DATE ( 2027, 12, 31 ) )
  ```

- Em `fato_clima_hora`, crie a coluna `data_local` (Transformar > Adicionar coluna > Data > Somente data, a partir de `tempo_local`).

Relacionamentos (um para muitos, direção única):
`dim_ponto[ponto_id]` → `fato_clima_hora[ponto_id]` e `dim_calendario[Date]` → `fato_clima_hora[data_local]`.

## 4. Medidas de partida

```
Horas de dado = COUNTROWS ( fato_clima_hora )

Vento médio (m/s) = AVERAGE ( fato_clima_hora[vento_ms] )

Vento máximo (m/s) = MAX ( fato_clima_hora[vento_ms] )

Chuva acumulada (mm) = SUM ( fato_clima_hora[chuva_mm] )

Limite de vento (m/s) = 8

Horas acima do limite =
VAR limite = [Limite de vento (m/s)]
RETURN
    CALCULATE ( COUNTROWS ( fato_clima_hora ), fato_clima_hora[vento_ms] >= limite )

% de horas acima do limite = DIVIDE ( [Horas acima do limite], [Horas de dado] )
```

O `8` do limite é só um exemplo para começar, **não é um padrão do setor**. Escolha e justifique o valor que fizer sentido para a pergunta que você está fazendo.

## 5. Páginas sugeridas

1. **Visão geral:** cartões com Vento médio e Chuva acumulada, mapa dos pontos (`lat`/`lon`) com o tamanho da bolha em Vento médio, e segmentação por `submercado`.
2. **Série no tempo:** linha de Vento médio por hora (eixo `tempo_local`), uma linha por submercado.
3. **El Niño:** colunas de `nino34_anom_3m` por `data`, com a linha de referência em +0,5 e −0,5.
4. **Conferência:** a tabela da camada 3 de `docs/VERIFICACAO_PYTHON.md`.

Para os gráficos, vale seguir a mesma lógica do site: uma cor por significado, polaridade do El Niño em vermelho e azul, e rótulos só onde ajudam a leitura.

## 6. Atualizar

Rode `python -m etl.run_all`, abra o `.pbix` e clique em **Atualizar**. Se mudou a pasta, mude só o parâmetro `PastaDados`.

## Cuidados

- Guarde o `.pbix` **fora** do Git ou use o Git LFS: ele pesa e muda a cada atualização.
- Os dados do Open-Meteo têm licença **não comercial** com atribuição (CC BY 4.0). Se o relatório for exibido para outras pessoas, inclua a fonte no rodapé.
