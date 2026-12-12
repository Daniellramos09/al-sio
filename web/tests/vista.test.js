import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  REGIOES, Z_MAX, Z_MIN, caixaDosEstados, criarProjecao, deslocarVista, limitarVista, prepararEstados,
  vistaPadrao, vistaParaCaixa, zoomNoPonto,
} from '../src/lib/geo.js'

const perto = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} != ${b} (tol ${tol})`)
const GRADE = { lat_max: 6, lat_min: -34, lon_min: -74, lon_max: -34, passo: 2 }
const L = 800

test('sem vista, a projeção mostra a grade inteira (como antes do zoom)', () => {
  const p = criarProjecao(GRADE, L)
  perto(p.lonParaX(-74), 0)
  perto(p.lonParaX(-34), L)
  perto(p.latParaY(6), 0)
  perto(p.latParaY(-34), p.altura)
  assert.equal(p.vista.z, 1)
})

test('ida e volta: pixel -> lon/lat -> pixel com zoom e centro quaisquer', () => {
  const p = criarProjecao(GRADE, L, { lonC: -40, latC: -8, z: 3.7 })
  for (const [x, y] of [[0, 0], [123, 456], [L, p.altura]]) {
    const [x2, y2] = [p.lonParaX(p.xParaLon(x)), p.latParaY(p.yParaLat(y))]
    perto(x2, x)
    perto(y2, y)
  }
})

test('o centro da vista fica no meio da tela', () => {
  const p = criarProjecao(GRADE, L, { lonC: -40, latC: -8, z: 4 })
  perto(p.lonParaX(-40), L / 2)
  perto(p.latParaY(-8), p.altura / 2)
})

test('zoom 2 mostra metade do território em cada direção', () => {
  const p = criarProjecao(GRADE, L, { lonC: -54, latC: -14, z: 2 })
  perto(p.xParaLon(0), -64)
  perto(p.xParaLon(L), -44)
  perto(p.yParaLat(0), -4)
  perto(p.yParaLat(p.altura), -24)
})

test('limitarVista: zoom 1 trava no centro; zoom maior deixa andar até a borda da grade', () => {
  const v1 = limitarVista(GRADE, { lonC: -40, latC: -10, z: 1 })
  assert.deepEqual(v1, vistaPadrao(GRADE))
  const v2 = limitarVista(GRADE, { lonC: -30, latC: 20, z: 2 })
  perto(v2.lonC, -34 - 10) // metade da largura visível = 20/2
  perto(v2.latC, 6 - 10)
})

test('limitarVista respeita Z_MIN e Z_MAX', () => {
  assert.equal(limitarVista(GRADE, { lonC: -54, latC: -14, z: 0.2 }).z, Z_MIN)
  assert.equal(limitarVista(GRADE, { lonC: -54, latC: -14, z: 99 }).z, Z_MAX)
})

test('zoomNoPonto mantém parado o ponto sob o cursor', () => {
  const v0 = limitarVista(GRADE, { lonC: -50, latC: -12, z: 2 })
  const p0 = criarProjecao(GRADE, L, v0)
  const [x, y] = [300, 200]
  const [lon, lat] = [p0.xParaLon(x), p0.yParaLat(y)]
  const v1 = zoomNoPonto(GRADE, L, v0, x, y, 1.5)
  perto(v1.z, 3)
  const p1 = criarProjecao(GRADE, L, v1)
  perto(p1.lonParaX(lon), x, 1e-6)
  perto(p1.latParaY(lat), y, 1e-6)
})

test('zoomNoPonto não passa de Z_MAX nem volta de Z_MIN', () => {
  let v = vistaPadrao(GRADE)
  for (let i = 0; i < 60; i++) v = zoomNoPonto(GRADE, L, v, 400, 300, 1.5)
  assert.equal(v.z, Z_MAX)
  for (let i = 0; i < 60; i++) v = zoomNoPonto(GRADE, L, v, 400, 300, 1 / 1.5)
  assert.equal(v.z, Z_MIN)
  assert.deepEqual(v, vistaPadrao(GRADE)) // voltou ao Brasil inteiro, centrado
})

test('deslocarVista: o conteúdo acompanha o gesto', () => {
  const v0 = { lonC: -54, latC: -14, z: 4 }
  const p0 = criarProjecao(GRADE, L, v0)
  const ponto = [-52, -10]
  const antes = [p0.lonParaX(ponto[0]), p0.latParaY(ponto[1])]
  const v1 = deslocarVista(GRADE, L, v0, 50, -30)
  const p1 = criarProjecao(GRADE, L, v1)
  perto(p1.lonParaX(ponto[0]), antes[0] + 50, 1e-6)
  perto(p1.latParaY(ponto[1]), antes[1] - 30, 1e-6)
})

test('deslocarVista com zoom 1 não mexe em nada', () => {
  const v = deslocarVista(GRADE, L, vistaPadrao(GRADE), 200, 100)
  assert.deepEqual(v, vistaPadrao(GRADE))
})

test('vistaParaCaixa enquadra a caixa inteira, com folga', () => {
  const caixa = [-48.8, -18.4, -34.7, -1.0] // algo como o Nordeste
  const v = vistaParaCaixa(GRADE, caixa, 1.1)
  const p = criarProjecao(GRADE, L, v)
  for (const [lon, lat] of [[caixa[0], caixa[1]], [caixa[2], caixa[3]], [caixa[0], caixa[3]], [caixa[2], caixa[1]]]) {
    const [x, y] = [p.lonParaX(lon), p.latParaY(lat)]
    assert.ok(x >= 0 && x <= L && y >= 0 && y <= p.altura, `(${lon}, ${lat}) caiu fora: ${x}, ${y}`)
  }
  assert.ok(v.z > 1.5, `zoom ${v.z}`)
})

test('vistaParaCaixa de um estado minúsculo respeita Z_MAX', () => {
  const v = vistaParaCaixa(GRADE, [-50, -10, -49.99, -9.99])
  assert.equal(v.z, Z_MAX)
})

test('caixaDosEstados reúne os estados pedidos e ignora os outros', () => {
  const quad = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]
  const estados = prepararEstados({
    type: 'FeatureCollection',
    features: [
      ['CE', quad(-41, -7, -37, -3)],
      ['RN', quad(-38, -7, -35, -5)],
      ['SP', quad(-53, -25, -44, -20)],
    ].map(([sigla, anel]) => ({ type: 'Feature', properties: { sigla, nome: sigla }, geometry: { type: 'Polygon', coordinates: [anel] } })),
  })
  assert.deepEqual(caixaDosEstados(estados, ['CE', 'RN']), [-41, -7, -35, -3])
  assert.equal(caixaDosEstados(estados, ['XX']), null)
  assert.equal(caixaDosEstados(null, ['CE']), null)
})

test('as regiões cobrem os 27 estados, sem repetir', () => {
  const todas = REGIOES.flatMap(([, siglas]) => siglas)
  assert.equal(todas.length, 27)
  assert.equal(new Set(todas).size, 27)
  assert.deepEqual(REGIOES.find(([n]) => n === 'Nordeste')[1].sort(), ['AL', 'BA', 'CE', 'MA', 'PB', 'PE', 'PI', 'RN', 'SE'])
})
