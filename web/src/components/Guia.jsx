// Guia curto ao lado do mapa: como ler a camada que está na tela e como mexer no mapa.
export default function Guia({ camada, alturaVento, temNordeste }) {
  return (
    <section className="cartao guia" aria-labelledby="guia-titulo">
      <h3 id="guia-titulo" className="cartao-subtitulo">Como ler este mapa</h3>
      <ul className="lista">
        {camada === 'vento' ? (
          <li>
            As linhas mostram <strong>para onde o vento sopra</strong>, a {alturaVento ?? 120} m de altura. A cor mostra a
            velocidade, em m/s (veja a legenda abaixo do mapa).
          </li>
        ) : (
          <li>
            A cor laranja mostra <strong>quanta chuva</strong> é prevista na hora exibida, em milímetros. Quanto mais forte
            a cor, mais chuva.
          </li>
        )}
        <li>Passe o mouse (ou toque) em qualquer ponto para ver o valor exato e <strong>de onde</strong> o vento vem.</li>
        <li>Aproxime com a roda do mouse ou com + e −, e arraste para mover. Em “Ir para…” você enquadra uma região ou um estado.</li>
        {temNordeste && <li>No <strong>Nordeste</strong> o mapa tem mais detalhe: aproxime para ver os nomes, os polos eólicos e a grade fina.</li>}
      </ul>
    </section>
  )
}
