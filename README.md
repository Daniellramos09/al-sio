# Alísio

> Alísio vem dos ventos alísios, que sopram do Atlântico para o Nordeste e alimentam os parques eólicos. Repositório: `al-sio` (sem acento, por causa do nome de repositório). Para trocar o nome exibido, mude este título e a constante `NOME_PROJETO` em `web/src/config.js`.

Vento em movimento, chuva e El Niño no Brasil, com **dados abertos**, e uma aba de estudo sobre clima e ações de energia. Projeto educacional: serve para praticar **ETL em Python, verificação de dados, Power BI e um front em React**, tudo com dado real.

## O que é isso, em linguagem simples

- **O que mostra:** um mapa do Brasil com o vento e a chuva previstos para as próximas 48 horas (uma camada por vez) e um gráfico do El Niño. O destaque é o Nordeste, onde está a maior parte da energia eólica.
- **De onde vêm os dados:** de fontes abertas (Open-Meteo para vento e chuva, NOAA para o El Niño, IBGE para os contornos dos estados).
- **O que o Python faz:** baixa os dados, confere se vieram certos, converte as unidades e salva em arquivos (CSV para Excel, SQL e Power BI; JSON para o site). Esse processo se chama **ETL**: Extrair, Transformar, Carregar.
- **O que o site faz:** lê os arquivos prontos e desenha o mapa e os gráficos. Ele não roda Python.
- **O que ele não faz:** não prevê o clima dos próximos meses (só 48 horas), não serve para operar usinas e não é recomendação de investimento.

O passo a passo completo, com o que cada parte da tela mostra, está em [`docs/COMO_FUNCIONA.md`](docs/COMO_FUNCIONA.md) e na aba **Como funciona** do próprio site.

```
 fontes abertas                Python (etl/)                 saídas                     onde aparece
┌────────────────┐    ┌─────────────────────────┐    ┌──────────────────────┐    ┌──────────────────┐
│ Open-Meteo     │───▶│ baixa → trata → valida  │───▶│ data/clean/*.csv     │───▶│ Power BI Desktop │
│ NOAA (El Niño) │    │ (recusa dado quebrado)  │    │ web/public/data/*.json│───▶│ site (React)     │
│ IBGE (estados) │    └─────────────────────────┘    └──────────────────────┘    └──────────────────┘
└────────────────┘                                                                   hospedado na Vercel
```

A Vercel **não roda Python**: o site só lê os JSON já gerados. Quem gera os dados é o ETL, na sua máquina ou no GitHub Actions.

## Situação atual

| Parte | Estado |
|---|---|
| ETL em Python (clima por ponto, grade de vento, grade fina do Nordeste, pontos do mapa, El Niño, malha dos estados, validação) | escrito, **130 testes passam com respostas simuladas** |
| Chamadas às APIs reais | **nunca executadas** (ver "O que não foi testado") |
| Site em React (mapa com **uma camada por vez** (vento ou chuva), **zoom e arrastar**, detalhe do Nordeste, cartão de introdução, aba "Como funciona", gráfico do El Niño, tabela por estado) | pronto; 51 testes de lógica e checagem em navegador (Chrome sem tela) com dados de teste |
| Power BI | roteiro escrito em `powerbi/README.md`, **não testado** |
| GitHub Actions | `docs/etl.yml` escrito (só execução manual; precisa ser copiado para `.github/workflows/`), **não testado** |
| Painel de ações | só a estrutura e os limites; **não calcula nada** de propósito |

## Primeiros passos (Windows, PowerShell)

Pré-requisitos: **Python 3.10+** e **Node 22 LTS** (o front exige Node 20.19 ou 22.12 ou mais novo).

### 1. Ambiente Python

```powershell
cd C:\Users\danie\Projetos\projetoClima
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

Se o PowerShell bloquear o `Activate.ps1`, rode uma vez `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`.

### 2. Testar as fontes reais (faça isto primeiro)

```powershell
python -m etl.diagnostico
```

Cada fonte recebe uma chamada pequena e a saída diz `[OK]` ou `[FALHA]` com o motivo. **Este código foi escrito sem conseguir acessar essas fontes**, então é aqui que as suposições erradas aparecem. Se algo falhar, envie a saída inteira para ajustar.

### 3. Testes e ETL

```powershell
pytest                       # 130 testes, sem internet
python -m etl.run_all        # previsão, grade de vento, grade fina do Nordeste, El Niño, pontos do mapa e (se faltar) malha dos estados
python -m etl.resumo         # resumo por ponto, para conferir no Power BI
```

Etapas soltas: `python -m etl.run_all --so enso` (ou `previsao`, `grade`, `nordeste`, `pontos`, `malha`). Se uma etapa falhar, as outras continuam e o código de saída é 1.

A etapa `nordeste` baixa uma grade de 0,5° só sobre o Nordeste (35 x 31 = **1085 pontos**, ~11 chamadas), o que soma bastante aos 441 pontos da grade do Brasil. O limite do Open-Meteo para isso **não foi conferido**. Para pular essa etapa: `python -m etl.run_all --sem nordeste` (o site funciona igual, só sem o detalhe). Para uma grade mais grossa: `$env:CLIMA_PASSO_NORDESTE = "1.0"` antes de rodar.

Histórico (reanálise) para o Power BI, por exemplo um mês:

```powershell
python -m etl.clima_pontos --modo historico --inicio 2026-11-01 --fim 2026-11-30
```

### 4. Site

```powershell
cd web
npm install
npm run dev        # serve em http://localhost:5173
npm test           # testes da lógica (vento, grade, geometria, cores)
npm run build      # build de produção em web/dist
```

Sem os JSON, o site mostra um aviso com os comandos para gerá-los. **Nenhum dado de exemplo vem junto**: o que aparece é sempre real, ou nada.

### Usando o mapa

- **Vento ou Chuva:** o mapa mostra uma camada por vez, para não ficar carregado. A dica (passando o mouse ou tocando) mostra os dois valores.
- **Opções** (canto da barra de controles): vento em movimento, pontos de referência e velocidade de "Passar as horas".
- **Roda do mouse** aproxima e afasta no ponto sob o cursor; **arrastar** move; **clique duplo** aproxima. No celular, arraste e use pinça (com o mapa aproximado) ou os botões + e −.
- **Ir para…** enquadra uma região (Nordeste, Norte, Centro-Oeste, Sudeste, Sul) ou um estado.
- Com o foco no mapa (Tab): setas movem, `+` e `-` dão zoom, `0` volta ao Brasil inteiro.
- **Detalhes só ao aproximar:** com o Brasil inteiro na tela ficam só o vento (ou a chuva) e os contornos. Siglas e a moldura tracejada da grade fina do Nordeste aparecem a partir de ~1,5× de zoom, os polos eólicos a partir de ~1,8× e capitais e hidrelétricas a partir de ~2,5× (limites em `web/src/lib/detalhe.js`). Losangos, círculos e quadrados são pontos de referência em posições **aproximadas**.
- A tabela por estado fica fechada; abra em "Ver como tabela, por estado".
- O cartão "O que é o Alísio?" no topo pode ser fechado (o navegador lembra) e reaberto pelo link no lugar dele.
- Os arquivos `vento_grade_nordeste.json` (~0,8 a 1 MB) e `pontos.json` são opcionais: sem eles o mapa usa só a grade do Brasil. A grade fina só entra se tiver exatamente as mesmas horas da principal, e o ETL cuida disso rodando as duas na mesma hora.

## Publicar

1. **GitHub:** `data/raw/` e `node_modules/` já estão no `.gitignore`. `web/public/data/*.json` e `data/clean/*.csv` **entram** no Git de propósito, porque é daí que o site lê. Para ligar esta pasta ao repositório (SSH):

   ```powershell
   cd C:\Users\danie\Projetos\projetoClima
   git init -b main
   git add .
   git commit -m "Primeira versão: ETL, site e documentação"
   git remote add origin git@github.com:Daniellramos09/al-sio.git
   git push -u origin main
   ```

   Se o `push` pedir autenticação e falhar, confira se a chave SSH está cadastrada em GitHub > Settings > SSH keys (`ssh -T git@github.com` testa). Se o repositório já tiver um README criado pelo GitHub, use `git pull origin main --allow-unrelated-histories` antes do push.
2. **Vercel:** importe o repositório e, em *Root Directory*, escolha **`web`**. O `web/vercel.json` já define o build do Vite.
3. **Atualizar os dados:** rode o ETL, faça commit dos JSON novos e dê push; a Vercel refaz o deploy. Para automatizar, use o workflow `docs/etl.yml`: **copie-o para `.github/workflows/etl.yml`** (a pasta `.github` é protegida e não pude gravar nela). Ele começa só manual; o agendamento está comentado. Risco conhecido: as máquinas do GitHub compartilham IPs, e o Open-Meteo limita por IP. Se aparecer erro 429, rode o ETL local.

## Estrutura

```
etl/            código Python (config, http, vento, clima_pontos, vento_grade, pontos_mapa, enso, malha_estados, validar, resumo, diagnostico, run_all)
tests/          testes do Python (pytest)
data/raw/       respostas brutas das APIs (fora do Git)
data/clean/     CSV tratados (Power BI lê daqui)
web/            site React (Vite); web/public/data/ recebe os JSON do ETL
docs/           como o projeto funciona (COMO_FUNCIONA.md) e como verificar o tratamento dos dados
powerbi/        roteiro do Power BI
docs/etl.yml    workflow do GitHub Actions (copie para .github/workflows/etl.yml)
```

## Fontes, licenças e atribuição

| Fonte | O que traz | Condição |
|---|---|---|
| [Open-Meteo](https://open-meteo.com/) | vento, chuva, temperatura (previsão e histórico) | API gratuita só para **uso não comercial**, com atribuição (CC BY 4.0) e limites de chamadas por dia/hora/minuto. O site já traz a atribuição no rodapé. |
| [NOAA CPC](https://www.cpc.ncep.noaa.gov/) | índice Niño 3.4 | dados públicos |
| [IBGE](https://www.ibge.gov.br/) | contornos dos estados | dados públicos |

- **Vercel Hobby** também é para uso pessoal/não comercial. Se o painel virar algo usado dentro de uma empresa, a licença do Open-Meteo e o plano da Vercel precisam ser revistos (existem planos pagos).
- O Open-Meteo avisa que a velocidade absoluta do vento de modelo **não deve ser usada sozinha para prever geração de energia**. Aqui o vento serve para visualização e estudo.
- O El Niño exibido é uma **aproximação** (média de 3 meses da anomalia ERSSTv5, base 1991-2020). O índice oficial (ONI/RONI) tem base e regras próprias.
- **Projeto educacional. Não é recomendação de investimento.**

## O que não foi testado

Tudo o que depende de acessar a internet a partir da minha máquina de trabalho, que bloqueia essas fontes. Não foi conferido:

1. Que o **Open-Meteo** devolve exatamente o formato esperado (lista para vários pontos, unidade `m/s`, variáveis `wind_speed_120m` e `wind_direction_120m`).
2. Que o **histórico** (reanálise) traz vento a 100 m, como o código assume.
3. Como o Open-Meteo **conta** várias coordenadas numa chamada para o limite diário (as grades de 441 + 1085 pontos podem pesar mais que "uma chamada" por lote). `python -m etl.diagnostico` faz um teste de 100 pontos de uma vez; se der erro 429 na rodada completa, espere e use `--sem nordeste`.
4. O **formato do arquivo da NOAA** (o código assume 10 colunas e falha alto se for diferente).
5. O endereço e os parâmetros da **API de malhas do IBGE**. Se falhar, baixe o GeoJSON das UFs no site do IBGE e use `python -m etl.malha_estados --arquivo caminho.geojson`.
6. O **Power BI** e o **GitHub Actions**, nunca executados.
7. As coordenadas dos 34 pontos são **aproximadas** (centro da cidade/região) e o submercado de cada um foi atribuído de forma simplificada, por estado.
8. O **zoom e os gestos** foram testados no Chrome sem tela, com mouse, teclado e eventos de toque simulados (inclusive a pinça), mas **não** num celular de verdade. E os testes visuais usaram retângulos no lugar dos contornos reais dos estados, então a aparência com o contorno do IBGE ainda precisa ser conferida por você.
9. O **mapa mais limpo** (uma camada por vez, detalhes só ao aproximar) e o **cartão de introdução** foram conferidos no Chrome sem tela, em tela de computador e de celular, com dados de teste. Os limites de zoom em que cada detalhe aparece são um primeiro palpite e podem pedir ajuste com os contornos e os dados reais.

Os testes que existem usam respostas que **eu mesmo escrevi** a partir da documentação. Eles provam que o código trata aquele formato, não que a fonte real o entrega.

## Próximas fases

1. **Esta fase:** rodar o diagnóstico, corrigir o que falhar, gerar os dados reais e abrir o site.
2. **Power BI:** montar o relatório e fazer a conferência cruzada de `docs/VERIFICACAO_PYTHON.md`.
3. **Dados de energia:** PLD da CCEE (dados abertos) e preços da B3 (COTAHIST), mesmo roteiro de validação.
4. **Painel de ações:** teste de hipótese clima × PLD × ações, mostrando também quando **não** há relação. Sem sinal de compra ou venda.
5. **Publicar** na Vercel e, se fizer sentido, agendar o ETL no GitHub Actions.
