// Cartão de boas-vindas no topo do mapa: o que é o projeto e o que ele não é, em poucas linhas.
// (Como ler o mapa fica no guia ao lado dele; o passo a passo dos dados, na aba "Como funciona".)
// A pessoa pode fechar; a escolha é lembrada pelo navegador (ver lib/preferencias.js).
export default function Introducao({ aberta, aoFechar, aoAbrir, aoVerComoFunciona }) {
  if (!aberta) {
    return (
      <p className="intro-fechada">
        <button type="button" className="link-botao" onClick={aoAbrir}>O que é o Alísio?</button>
      </p>
    )
  }
  return (
    <section className="cartao intro" aria-labelledby="intro-titulo">
      <div className="intro-texto">
        <h2 id="intro-titulo" className="cartao-titulo">O que é o Alísio?</h2>
        <p>
          Um mapa do Brasil com o <strong>vento</strong> e a <strong>chuva</strong> previstos para as próximas 48 horas e,
          mais abaixo, o <strong>El Niño</strong>, que muda o clima do país ao longo dos meses. O destaque é o Nordeste, onde
          está a maior parte da energia eólica. <strong>Não é uma previsão para os próximos meses nem recomendação de investimento:</strong>{' '}
          é um projeto de estudo, feito com dados abertos.
        </p>
      </div>
      <div className="intro-acoes">
        <button type="button" className="botao" onClick={aoVerComoFunciona}>Como funciona</button>
        <button type="button" className="link-botao" onClick={aoFechar}>Entendi, fechar</button>
      </div>
    </section>
  )
}
