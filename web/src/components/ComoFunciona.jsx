import { AVISO_INVESTIMENTO } from '../config.js'

const FLUXO = [
  [
    'Fontes abertas',
    'Open-Meteo (vento e chuva previstos), NOAA (El Niño) e IBGE (contornos dos estados). São gratuitas para uso educacional.',
  ],
  [
    'ETL em Python',
    'ETL quer dizer Extrair, Transformar e Carregar. O Python baixa os dados, confere se vieram completos, converte as unidades e salva. Se algo vier quebrado, ele recusa em vez de seguir.',
  ],
  [
    'Arquivos prontos',
    'CSV (na pasta data/clean) para Excel, SQL e Power BI, e JSON (em web/public/data) para o site.',
  ],
  [
    'Site e Power BI',
    'O site, feito em React, lê os JSON e desenha o mapa e os gráficos. O Power BI lê os mesmos CSV; o relatório ainda será montado.',
  ],
]

const PARTES = [
  ['Camada Vento ou Chuva', 'O mapa mostra uma coisa por vez. Vento: linhas em movimento a 120 m de altura. Chuva: manchas laranja, em milímetros por hora.'],
  ['Linha do tempo', 'O botão “Passar as horas” e o controle deslizante percorrem as próximas 48 horas da previsão. A hora aparece no horário de Brasília.'],
  ['Zoom e “Ir para…”', 'Aproxime para ver mais detalhe. No Nordeste, a previsão usa uma grade mais fina (pontos a cada 0,5°, contra 2° no resto do país).'],
  ['Pontos de referência', 'Losango é polo eólico, círculo é capital, quadrado é hidrelétrica. As posições são aproximadas, não as coordenadas oficiais. O vento mostrado neles vem do mapa, não de uma medição.'],
  ['Tabela por estado', 'É o mesmo mapa em forma de números: o valor no centro de cada estado, ordenado do vento mais forte para o mais fraco.'],
  ['Gráfico do El Niño', 'Mostra se o Oceano Pacífico está mais quente (El Niño) ou mais frio (La Niña) que o normal. Em geral, o El Niño tende a trazer mais chuva ao Sul e menos a partes do Centro, Sudeste e Norte, mas nenhum efeito é garantido.'],
  ['Painel de ações', 'Ainda não calcula nada. Marca o lugar de uma pergunta de estudo: o clima ajuda a explicar o comportamento das ações de empresas de energia?'],
]

export default function ComoFunciona() {
  return (
    <div className="coluna">
      <section className="cartao">
        <h2 className="cartao-titulo">Como o Alísio funciona</h2>
        <p>
          O Alísio pega previsões de tempo abertas, arruma esses dados com Python e mostra o resultado num mapa. Ele também
          serve de exercício: o mesmo conjunto de dados pode ser explorado em Python, SQL, Excel e Power BI.
        </p>
      </section>

      <section className="cartao">
        <h3 className="cartao-subtitulo">O caminho dos dados</h3>
        <ol className="fluxo">
          {FLUXO.map(([titulo, texto], i) => (
            <li key={titulo} className="fluxo-passo">
              <span className="fluxo-num" aria-hidden="true">{i + 1}</span>
              <div>
                <strong>{titulo}</strong>
                <p>{texto}</p>
              </div>
            </li>
          ))}
        </ol>
        <p className="nota">A hospedagem do site (Vercel) não roda Python: ela só entrega os arquivos que o ETL já gerou.</p>
      </section>

      <section className="cartao">
        <h3 className="cartao-subtitulo">O que cada parte da tela mostra</h3>
        <dl className="definicoes">
          {PARTES.map(([termo, texto]) => (
            <div key={termo}>
              <dt>{termo}</dt>
              <dd>{texto}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="cartao">
        <h3 className="cartao-subtitulo">Por que vento, chuva e El Niño?</h3>
        <ul className="lista">
          <li>O <strong>vento</strong> move as turbinas dos parques eólicos, e o Nordeste concentra a maior parte deles.</li>
          <li>A <strong>chuva</strong> enche os reservatórios das hidrelétricas, a outra grande fonte de energia do país.</li>
          <li>O <strong>El Niño</strong> muda a chuva e o calor de regiões inteiras por meses, e por isso pode mexer com a geração de energia e com o preço dela.</li>
        </ul>
      </section>

      <section className="cartao">
        <h3 className="cartao-subtitulo">O que o Alísio não faz</h3>
        <ul className="lista">
          <li>
            <strong>Não prevê o clima dos próximos meses.</strong> O mapa vai até 48 horas à frente. Previsões de meses à
            frente são probabilidades para uma estação inteira (por exemplo, “mais chance de chuva acima da média no Sul no verão”),
            não dizem o que acontece em cada dia. Elas vêm de centros como INMET, CPTEC e NOAA.
          </li>
          <li>Não serve para operar usinas nem para estimar quanto uma usina vai gerar.</li>
          <li>{AVISO_INVESTIMENTO}</li>
        </ul>
      </section>
    </div>
  )
}
