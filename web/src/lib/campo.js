// Campo de vento/chuva em grade regular, com interpolação no espaço e no tempo.
//
// Convenção (igual à do ETL em Python, etl/vento.py):
//   u > 0: vento soprando PARA o leste     v > 0: vento soprando PARA o norte
//   direção meteorológica = DE ONDE o vento vem (0° = vindo do norte)
//
// Ordem dos pontos na grade: linha-maior, do NORTE para o SUL e de OESTE para LESTE.

// Monta um campo a partir de um JSON do ETL (sem a grade regional).
function construir(dados) {
  const { grade, horas } = dados
  const nLat = grade.n_lat
  const nLon = grade.n_lon
  const n = nLat * nLon
  if (nLat < 2 || nLon < 2) throw new Error('A grade precisa de pelo menos 2x2 pontos.')

  // null (sem dado) conta como calmo (0). No arquivo isso é raro: o ETL recusa mais de 2% de nulos.
  const converter = (matriz, nome) => {
    if (matriz.length !== horas.length) {
      throw new Error(`${nome}: ${matriz.length} horas, mas há ${horas.length} horas no arquivo.`)
    }
    return matriz.map((linha) => {
      if (linha.length !== n) throw new Error(`${nome}: tamanho ${linha.length}, esperado ${n}.`)
      return Float32Array.from(linha, (x) => (x === null ? 0 : x))
    })
  }

  const campo = {
    grade,
    horas,
    nHoras: horas.length,
    alturaVento: dados.altura_vento_m ?? null,
    nLat,
    nLon,
    u: converter(dados.u, 'u'),
    v: converter(dados.v, 'v'),
    chuva: converter(dados.chuva_mm, 'chuva_mm'),
    uAtual: new Float32Array(n),
    vAtual: new Float32Array(n),
    chuvaAtual: new Float32Array(n),
    regional: null,
    avisoRegional: null,
  }
  fixarTempo(campo, 0)
  return campo
}

// Campo do Brasil + (opcional) uma grade mais fina sobre uma região, como o Nordeste.
// Onde a grade fina cobre o ponto, ela é usada; fora dela, a grade do Brasil.
// A grade fina só entra se as horas forem exatamente as mesmas (senão o tempo não casa).
export function criarCampo(dados, dadosRegional = null) {
  const campo = construir(dados)
  if (dadosRegional) {
    try {
      const regional = construir(dadosRegional)
      if (regional.horas.length === campo.horas.length && regional.horas.every((h, i) => h === campo.horas[i])) {
        campo.regional = regional
        fixarTempo(campo, 0)
      } else {
        campo.avisoRegional = 'A grade fina do Nordeste foi gerada em outra janela de horas e não foi usada. Rode o ETL de novo.'
      }
    } catch (e) {
      campo.avisoRegional = `A grade fina do Nordeste está num formato inesperado e não foi usada: ${e.message}`
    }
  }
  return campo
}

// Mistura as duas horas vizinhas de `t` (t em horas, fracionário) nos vetores "Atual".
export function fixarTempo(campo, t) {
  const tMax = campo.nHoras - 1
  const tt = Math.min(Math.max(t, 0), tMax)
  const h0 = Math.floor(tt)
  const h1 = Math.min(h0 + 1, tMax)
  const f = tt - h0
  const n = campo.uAtual.length
  for (let i = 0; i < n; i++) {
    const u0 = campo.u[h0][i]
    const u1 = campo.u[h1][i]
    const v0 = campo.v[h0][i]
    const v1 = campo.v[h1][i]
    const c0 = campo.chuva[h0][i]
    const c1 = campo.chuva[h1][i]
    campo.uAtual[i] = u0 + (u1 - u0) * f
    campo.vAtual[i] = v0 + (v1 - v0) * f
    campo.chuvaAtual[i] = c0 + (c1 - c0) * f
  }
  if (campo.regional) fixarTempo(campo.regional, t)
}

// Interpolação bilinear em (lon, lat) sobre os vetores U, V e C (chuva).
// Escreve em `saida` {u, v, chuva}. Devolve false se o ponto está fora da grade.
function bilinear(campo, lon, lat, saida, U, V, C) {
  const g = campo.grade
  const x = (lon - g.lon_min) / g.passo
  const y = (g.lat_max - lat) / g.passo
  if (!(x >= 0 && y >= 0 && x <= campo.nLon - 1 && y <= campo.nLat - 1)) return false

  const x0 = Math.min(Math.floor(x), campo.nLon - 2)
  const y0 = Math.min(Math.floor(y), campo.nLat - 2)
  const fx = x - x0
  const fy = y - y0
  const i00 = y0 * campo.nLon + x0
  const i10 = i00 + 1
  const i01 = i00 + campo.nLon
  const i11 = i01 + 1
  const w00 = (1 - fx) * (1 - fy)
  const w10 = fx * (1 - fy)
  const w01 = (1 - fx) * fy
  const w11 = fx * fy

  saida.u = U[i00] * w00 + U[i10] * w10 + U[i01] * w01 + U[i11] * w11
  saida.v = V[i00] * w00 + V[i10] * w10 + V[i01] * w01 + V[i11] * w11
  saida.chuva = C[i00] * w00 + C[i10] * w10 + C[i01] * w01 + C[i11] * w11
  return true
}

// No instante atual do campo (o último passado a fixarTempo).
export function amostrar(campo, lon, lat, saida) {
  const r = campo.regional
  if (r && bilinear(r, lon, lat, saida, r.uAtual, r.vAtual, r.chuvaAtual)) return true
  return bilinear(campo, lon, lat, saida, campo.uAtual, campo.vAtual, campo.chuvaAtual)
}

// Numa hora cheia (índice inteiro), sem mexer no estado do campo.
export function amostrarHora(campo, hora, lon, lat, saida) {
  const h = Math.min(Math.max(Math.round(hora), 0), campo.nHoras - 1)
  const r = campo.regional
  if (r && bilinear(r, lon, lat, saida, r.u[h], r.v[h], r.chuva[h])) return true
  return bilinear(campo, lon, lat, saida, campo.u[h], campo.v[h], campo.chuva[h])
}

// Passo (em graus) da grade que responde em (lon, lat): o da grade fina, se ela cobre o ponto.
export function passoEm(campo, lon, lat) {
  const r = campo.regional
  if (r) {
    const g = r.grade
    if (lon >= g.lon_min && lon <= g.lon_max && lat >= g.lat_min && lat <= g.lat_max) return g.passo
  }
  return campo.grade.passo
}

// (u, v) -> velocidade e direção de ONDE o vento vem (0 a 360). Calmo -> dir null.
export function velocidadeDirecao(u, v) {
  const vel = Math.hypot(u, v)
  if (vel < 1e-6) return { vel: 0, dir: null }
  const dir = ((Math.atan2(-u, -v) * 180) / Math.PI + 360) % 360
  return { vel, dir }
}

const CARDEAIS = ['N', 'NE', 'L', 'SE', 'S', 'SO', 'O', 'NO']
export function rotuloCardeal(graus) {
  return CARDEAIS[Math.round(graus / 45) % 8]
}
