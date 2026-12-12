# Como o Alísio funciona

Este texto explica o projeto sem pressupor conhecimento prévio. A mesma explicação aparece na aba **Como funciona** do site.

## Em uma frase

O Alísio pega previsões de tempo abertas, arruma esses dados com Python e mostra o resultado num mapa. Também serve de exercício: o mesmo conjunto de dados pode ser explorado em Python, SQL, Excel e Power BI.

## O caminho dos dados

```
1. Fontes abertas  ->  2. ETL em Python  ->  3. Arquivos prontos  ->  4. Site e Power BI
```

1. **Fontes abertas.** Open-Meteo (vento e chuva previstos), NOAA (índice do El Niño) e IBGE (contornos dos estados). São gratuitas para uso educacional.
2. **ETL em Python.** ETL quer dizer Extrair, Transformar e Carregar. O Python baixa os dados, confere se vieram completos, converte as unidades e salva. Se algo vier quebrado, ele recusa em vez de seguir (código na pasta `etl/`).
3. **Arquivos prontos.** CSV em `data/clean/` (para Excel, SQL e Power BI) e JSON em `web/public/data/` (para o site).
4. **Site e Power BI.** O site, feito em React, lê os JSON e desenha o mapa e os gráficos. O Power BI lê os mesmos CSV (o relatório ainda será montado).

A hospedagem do site (Vercel) não roda Python: ela só entrega os arquivos que o ETL já gerou.

## O que cada parte da tela mostra

| Parte | O que mostra |
|---|---|
| **Vento ou Chuva** | O mapa mostra uma coisa por vez. Vento: linhas em movimento a 120 m de altura, perto do eixo de uma turbina. Chuva: manchas laranja, em milímetros por hora. |
| **Linha do tempo** | "Passar as horas" e o controle deslizante percorrem as próximas 48 horas da previsão, no horário de Brasília. |
| **Zoom e "Ir para…"** | Ao aproximar aparecem mais detalhes. No Nordeste, a previsão usa uma grade mais fina (pontos a cada 0,5°, contra 2° no resto do país). |
| **Pontos de referência** | Losango é polo eólico, círculo é capital, quadrado é hidrelétrica. As posições são aproximadas. O vento mostrado neles vem do mapa, não de uma medição. |
| **Tabela por estado** | O mesmo mapa em números: o valor no centro de cada estado, do vento mais forte para o mais fraco. |
| **Gráfico do El Niño** | Mostra se o Pacífico está mais quente (El Niño) ou mais frio (La Niña) que o normal. Em geral, o El Niño tende a trazer mais chuva ao Sul e menos a partes do Centro, Sudeste e Norte, mas nenhum efeito é garantido. |
| **Painel de ações** | Ainda não calcula nada. Marca o lugar de uma pergunta de estudo: o clima ajuda a explicar o comportamento das ações de empresas de energia? |

## Por que vento, chuva e El Niño?

- O **vento** move as turbinas dos parques eólicos, e o Nordeste concentra a maior parte deles.
- A **chuva** enche os reservatórios das hidrelétricas, a outra grande fonte de energia do país.
- O **El Niño** muda a chuva e o calor de regiões inteiras por meses, e por isso pode mexer com a geração de energia e com o preço dela.

## O que o Alísio não faz

- **Não prevê o clima dos próximos meses.** O mapa vai até 48 horas à frente. Previsões de meses à frente são probabilidades para uma estação inteira (por exemplo, "mais chance de chuva acima da média no Sul no verão") e não dizem o que acontece em cada dia. Elas vêm de centros como INMET, CPTEC e NOAA.
- Não serve para operar usinas nem para estimar quanto uma usina vai gerar.
- Projeto educacional. Não é recomendação de investimento.
