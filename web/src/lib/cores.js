// Cores do mapa e do gráfico. Todos os hex vêm da paleta documentada do dataviz:
//   rampa sequencial azul (passos 250, 400, 550, 600, 700, 100),
//   polos divergentes azul/vermelho (slots 1 e 8), laranja (slot 2) para a segunda escala,
//   superfícies e tintas de palette.md.
// Na superfície ESCURA a magnitude cresce para o CLARO (a âncora inverte); na clara, para o escuro.

export const TEMAS = {
  claro: {
    superficie: '#ffffff',
    fundoPagina: '#f9f9f9',
    tinta: '#191919',
    tintaSec: '#666666',
    grade: '#e7e7e7',
    eixo: '#c2c2c2',
    // [velocidade m/s, cor]: lento = claro, rápido = escuro
    vento: [
      [0, '#84b9f3'],
      [4, '#338ced'],
      [9, '#1b64be'],
      [15, '#0e3d7e'],
    ],
    chuva: [244, 114, 48], // laranja, slot 2 (claro)
    poloQuente: '#ec4647',
    poloFrio: '#257de0',
    neutro: '#666666',
  },
  escuro: {
    superficie: '#191919',
    fundoPagina: '#0b0b0b',
    tinta: '#efefef',
    tintaSec: '#9c9c9c',
    grade: '#303030',
    eixo: '#474747',
    // lento = escuro, rápido = claro
    vento: [
      [0, '#1757ac'],
      [4, '#338ced'],
      [9, '#84b9f3'],
      [15, '#cce3fd'],
    ],
    chuva: [231, 102, 36], // laranja, slot 2 (escuro)
    poloQuente: '#eb6263',
    poloFrio: '#338ced',
    neutro: '#9c9c9c',
  },
}

function hexParaRgb(hex) {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

// Interpola linearmente entre as paradas da rampa. Acima da última parada, fica na última.
export function corVento(vel, tema) {
  const paradas = TEMAS[tema].vento
  if (vel <= paradas[0][0]) return paradas[0][1]
  for (let i = 1; i < paradas.length; i++) {
    const [v1, c1] = paradas[i]
    if (vel <= v1) {
      const [v0, c0] = paradas[i - 1]
      const f = (vel - v0) / (v1 - v0)
      const a = hexParaRgb(c0)
      const b = hexParaRgb(c1)
      const rgb = a.map((x, k) => Math.round(x + (b[k] - x) * f))
      return `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`
    }
  }
  return paradas[paradas.length - 1][1]
}

// Luminância relativa aproximada (0 a 1) de "#rrggbb" ou "rgb(r,g,b)". Usada nos testes.
export function luminancia(cor) {
  const rgb = cor.startsWith('#') ? hexParaRgb(cor) : cor.match(/\d+/g).map(Number)
  const [r, g, b] = rgb.map((c) => {
    const s = c / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

// Faixas de velocidade para agrupar as partículas por cor (um traço por faixa).
export const LIMITES_FAIXA = [1.5, 3, 5, 7.5, 10, 13]
export function indiceFaixa(vel) {
  let i = 0
  while (i < LIMITES_FAIXA.length && vel >= LIMITES_FAIXA[i]) i++
  return i
}
export function coresDasFaixas(tema) {
  const pontos = [0.7, ...LIMITES_FAIXA.map((l, i) => (l + (LIMITES_FAIXA[i + 1] ?? l + 3)) / 2)]
  return pontos.map((p) => corVento(p, tema))
}

// Cor da chuva: laranja com opacidade crescente (magnitude). `mm` em mm na hora.
export function alfaChuva(mm) {
  if (!(mm >= 0.1)) return 0
  return Math.min(0.85, Math.sqrt(mm / 6) * 0.85)
}
