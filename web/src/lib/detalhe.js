// Quanto detalhe o mapa mostra em cada nível de zoom. Com o Brasil inteiro na tela (zoom 1) só ficam
// o vento (ou a chuva) e os contornos; nomes, pontos e moldura aparecem conforme a pessoa se aproxima.
// Os limites ficam todos aqui para o mapa e os testes usarem os mesmos números.

export const Z_SIGLAS = 1.5 // siglas e nomes dos estados
export const Z_MOLDURA = 1.5 // moldura tracejada e rótulo da grade fina
export const Z_POLOS = 1.8 // polos eólicos
export const Z_PONTOS_TODOS = 2.5 // capitais e hidrelétricas
export const Z_ROTULOS_PONTOS = 3 // nomes dos pontos (antes disso, só se houver poucos na tela)
export const Z_ROTULOS_POUCOS = 2
export const MAX_POUCOS = 10

export function nivelDeDetalhe(z) {
  return {
    siglas: z >= Z_SIGLAS,
    moldura: z >= Z_MOLDURA,
    polos: z >= Z_POLOS,
    pontosTodos: z >= Z_PONTOS_TODOS,
  }
}

// O ponto é desenhado neste zoom? (polos primeiro; capitais e hidrelétricas só mais de perto)
export function pontoVisivel(tipo, z) {
  if (tipo === 'polo_eolico') return z >= Z_POLOS
  return z >= Z_PONTOS_TODOS
}

// Os nomes dos pontos aparecem de perto, ou um pouco antes se houver poucos pontos na tela.
export function mostrarRotulosPontos(z, quantidade) {
  return z >= Z_ROTULOS_PONTOS || (z >= Z_ROTULOS_POUCOS && quantidade < MAX_POUCOS)
}

// Partículas de vento: densidade proporcional à área, com teto e piso.
export const AREA_POR_PARTICULA = 260 // px² por partícula
export const MIN_PARTICULAS = 450
export const MAX_PARTICULAS = 3200

export function quantidadeParticulas(largura, altura) {
  return Math.max(MIN_PARTICULAS, Math.min(MAX_PARTICULAS, Math.round((largura * altura) / AREA_POR_PARTICULA)))
}
