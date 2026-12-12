// Projeção simples (equiretangular), geometria dos estados e a "vista" do mapa (zoom e arrastar).

export const Z_MIN = 1
export const Z_MAX = 14

const limitar = (x, a, b) => Math.min(Math.max(x, a), b)

// Vista = o que o mapa mostra: centro (lonC, latC) e zoom z (1 = o Brasil inteiro).
export function vistaPadrao(grade) {
  return { lonC: (grade.lon_min + grade.lon_max) / 2, latC: (grade.lat_min + grade.lat_max) / 2, z: 1 }
}

// Mantém a vista dentro da grade: com zoom z, a janela visível tem (tamanho da grade / z) de lado.
export function limitarVista(grade, v) {
  const z = limitar(v.z, Z_MIN, Z_MAX)
  const meioLon = (grade.lon_max - grade.lon_min) / (2 * z)
  const meioLat = (grade.lat_max - grade.lat_min) / (2 * z)
  return {
    z,
    lonC: limitar(v.lonC, grade.lon_min + meioLon, grade.lon_max - meioLon),
    latC: limitar(v.latC, grade.lat_min + meioLat, grade.lat_max - meioLat),
  }
}

// lon/lat <-> pixel. A altura segue a proporção real: 1° de longitude encolhe com cos(latitude).
// Sem `vista`, mostra a grade inteira (zoom 1).
export function criarProjecao(grade, largura, vista = null) {
  const lonSpan = grade.lon_max - grade.lon_min
  const latSpan = grade.lat_max - grade.lat_min
  const cosMeio = Math.cos((((grade.lat_max + grade.lat_min) / 2) * Math.PI) / 180)
  const kx0 = largura / lonSpan
  const ky0 = kx0 / cosMeio
  const altura = latSpan * ky0
  const v = vista ?? vistaPadrao(grade)
  const kx = kx0 * v.z
  const ky = ky0 * v.z
  return {
    largura,
    altura,
    kx,
    ky,
    kx0,
    ky0,
    vista: v,
    lonParaX: (lon) => (lon - v.lonC) * kx + largura / 2,
    latParaY: (lat) => (v.latC - lat) * ky + altura / 2,
    xParaLon: (x) => v.lonC + (x - largura / 2) / kx,
    yParaLat: (y) => v.latC - (y - altura / 2) / ky,
  }
}

// Zoom por `fator` mantendo parado o ponto (x, y) da tela (o que está sob o mouse).
export function zoomNoPonto(grade, largura, vista, x, y, fator) {
  const proj = criarProjecao(grade, largura, vista)
  const lon = proj.xParaLon(x)
  const lat = proj.yParaLat(y)
  const z = limitar(vista.z * fator, Z_MIN, Z_MAX)
  const kx = proj.kx0 * z
  const ky = proj.ky0 * z
  return limitarVista(grade, {
    z,
    lonC: lon - (x - largura / 2) / kx,
    latC: lat + (y - proj.altura / 2) / ky,
  })
}

// Arrasta o mapa por (dx, dy) pixels: o conteúdo acompanha o dedo ou o mouse.
export function deslocarVista(grade, largura, vista, dx, dy) {
  const proj = criarProjecao(grade, largura, vista)
  return limitarVista(grade, { z: vista.z, lonC: vista.lonC - dx / proj.kx, latC: vista.latC + dy / proj.ky })
}

// Vista que enquadra a caixa [lonMin, latMin, lonMax, latMax] com uma folga (margem > 1).
export function vistaParaCaixa(grade, caixa, margem = 1.15) {
  const [x0, y0, x1, y1] = caixa
  const zLon = (grade.lon_max - grade.lon_min) / Math.max((x1 - x0) * margem, 1e-6)
  const zLat = (grade.lat_max - grade.lat_min) / Math.max((y1 - y0) * margem, 1e-6)
  return limitarVista(grade, { z: Math.min(zLon, zLat), lonC: (x0 + x1) / 2, latC: (y0 + y1) / 2 })
}

// Caixa que reúne os estados de `siglas`. null se nenhum for encontrado.
export function caixaDosEstados(estados, siglas) {
  let caixa = null
  for (const e of estados ?? []) {
    if (!siglas.includes(e.sigla)) continue
    caixa = caixa
      ? [Math.min(caixa[0], e.caixa[0]), Math.min(caixa[1], e.caixa[1]), Math.max(caixa[2], e.caixa[2]), Math.max(caixa[3], e.caixa[3])]
      : [...e.caixa]
  }
  return caixa
}

// Regiões do IBGE, por sigla de estado.
export const REGIOES = [
  ['Nordeste', ['MA', 'PI', 'CE', 'RN', 'PB', 'PE', 'AL', 'SE', 'BA']],
  ['Norte', ['AC', 'AP', 'AM', 'PA', 'RO', 'RR', 'TO']],
  ['Centro-Oeste', ['DF', 'GO', 'MT', 'MS']],
  ['Sudeste', ['ES', 'MG', 'RJ', 'SP']],
  ['Sul', ['PR', 'RS', 'SC']],
]

// Ray casting. `anel` = [[lon, lat], ...]
export function pontoNoAnel(lon, lat, anel) {
  let dentro = false
  for (let i = 0, j = anel.length - 1; i < anel.length; j = i++) {
    const [xi, yi] = anel[i]
    const [xj, yj] = anel[j]
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) dentro = !dentro
  }
  return dentro
}

// Polígono = [anel externo, ...buracos]
export function pontoNoPoligono(lon, lat, poligono) {
  if (!pontoNoAnel(lon, lat, poligono[0])) return false
  for (let k = 1; k < poligono.length; k++) {
    if (pontoNoAnel(lon, lat, poligono[k])) return false
  }
  return true
}

export function poligonosDaGeometria(geom) {
  if (!geom) return []
  if (geom.type === 'Polygon') return [geom.coordinates]
  if (geom.type === 'MultiPolygon') return geom.coordinates
  return []
}

// Área e centroide (fórmula do cadarço) de um anel. Área com sinal.
export function areaCentroideAnel(anel) {
  let a = 0
  let cx = 0
  let cy = 0
  for (let i = 0, j = anel.length - 1; i < anel.length; j = i++) {
    const [x0, y0] = anel[j]
    const [x1, y1] = anel[i]
    const f = x0 * y1 - x1 * y0
    a += f
    cx += (x0 + x1) * f
    cy += (y0 + y1) * f
  }
  a /= 2
  if (Math.abs(a) < 1e-12) return { area: 0, centro: anel[0] }
  return { area: a, centro: [cx / (6 * a), cy / (6 * a)] }
}

// Lê o GeoJSON e prepara caixa, centro e polígonos de cada estado.
export function prepararEstados(geojson) {
  return geojson.features.map((f) => {
    const poligonos = poligonosDaGeometria(f.geometry)
    let minLon = Infinity, maxLon = -Infinity, minLat = Infinity, maxLat = -Infinity
    let maior = { area: 0, centro: [0, 0] }
    for (const poli of poligonos) {
      for (const [lon, lat] of poli[0]) {
        if (lon < minLon) minLon = lon
        if (lon > maxLon) maxLon = lon
        if (lat < minLat) minLat = lat
        if (lat > maxLat) maxLat = lat
      }
      const r = areaCentroideAnel(poli[0])
      if (Math.abs(r.area) > Math.abs(maior.area)) maior = r
    }
    return {
      sigla: f.properties.sigla,
      nome: f.properties.nome,
      poligonos,
      caixa: [minLon, minLat, maxLon, maxLat],
      centro: maior.centro,
    }
  })
}

export function estadoEm(estados, lon, lat) {
  if (!estados) return null
  for (const e of estados) {
    const [x0, y0, x1, y1] = e.caixa
    if (lon < x0 || lon > x1 || lat < y0 || lat > y1) continue
    for (const poli of e.poligonos) {
      if (pontoNoPoligono(lon, lat, poli)) return e
    }
  }
  return null
}
