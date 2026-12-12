import { AVISO_INVESTIMENTO } from '../config.js'

// Universo inicial de estudo, tirado de fontes públicas durante o planejamento.
// Conferir a lista e os códigos atuais na B3 antes de usar (empresas mudam de nome e de código).
const UNIVERSO = [
  'EGIE3', 'AXIA3', 'AXIA6', 'AURE3', 'SRNA3', 'ENEV3', 'TAEE11',
  'ISAE4', 'ALUP11', 'CPLE3', 'CPLE6', 'ENGI11', 'EQTL3', 'NEOE3',
]

const ETAPAS = [
  ['Preços', 'Cotações históricas da B3 (arquivo COTAHIST). Esses preços não são ajustados por dividendos, então os retornos precisam de cuidado.'],
  ['Preço de energia', 'PLD horário e médias semanais/mensais por submercado, dos dados abertos da CCEE.'],
  ['Clima', 'Vento, chuva e a série do El Niño, as mesmas já usadas no mapa.'],
  ['Teste', 'Comparar retornos das empresas com o PLD e o clima, com defasagens, e medir quanto da variação isso realmente explica.'],
]

export default function PainelAcoes() {
  return (
    <div className="coluna">
      <section className="cartao">
        <h2 className="cartao-titulo">Clima e ações de energia</h2>
        <p className="aviso-forte">{AVISO_INVESTIMENTO}</p>
        <p>
          Esta aba ainda não calcula nada. Ela marca o lugar de uma pergunta de estudo:
          <strong> o clima e o preço da energia ajudam a explicar o comportamento das ações de empresas do setor?</strong>
          {' '}A resposta honesta pode ser “pouco” ou “só em alguns casos”, e o painel deve mostrar isso com clareza.
        </p>
        <p>
          O painel <strong>não vai emitir sinal de compra ou venda</strong>. Ele vai mostrar relações medidas nos dados,
          com os limites de cada uma.
        </p>
      </section>

      <section className="cartao">
        <h3 className="cartao-subtitulo">Como será construído</h3>
        <ol className="etapas">
          {ETAPAS.map(([titulo, texto]) => (
            <li key={titulo}><strong>{titulo}.</strong> {texto}</li>
          ))}
        </ol>
      </section>

      <section className="cartao">
        <h3 className="cartao-subtitulo">Universo inicial de estudo</h3>
        <ul className="fichas" aria-label="Códigos de negociação em estudo">
          {UNIVERSO.map((c) => <li key={c}>{c}</li>)}
        </ul>
        <p className="nota">
          Lista de partida para o estudo, a conferir na B3. O índice setorial de energia elétrica (IEE) serviria de comparação.
        </p>
      </section>

      <section className="cartao">
        <h3 className="cartao-subtitulo">Limites que já se conhecem</h3>
        <ul className="lista">
          <li>Correlação não é causa: duas séries podem andar juntas por coincidência ou por um terceiro fator.</li>
          <li>Séries curtas e poucos eventos de El Niño forte deixam qualquer resultado frágil.</li>
          <li>A literatura sobre El Niño e vento no Brasil não é unânime, então “mais El Niño” não significa “mais vento”.</li>
          <li>O preço de uma ação reflete muita coisa além do clima: juros, regulação, dívida, resultado da empresa.</li>
          <li>Este projeto é um estudo. Qualquer decisão de investimento é responsabilidade de quem decide.</li>
        </ul>
      </section>
    </div>
  )
}
