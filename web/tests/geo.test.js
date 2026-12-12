import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  areaCentroideAnel, criarProjecao, estadoEm, pontoNoAnel, pontoNoPoligono, prepararEstados,
} from '../src/lib/geo.js'

const quadrado = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]
const perto = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${a} != ${b}`)

test('ponto dentro e fora de um anel', () => {
  const anel = quadrado(0, 0, 10, 10)
  assert.equal(pontoNoAnel(5, 5, anel), true)
  assert.equal(pontoNoAnel(15, 5, anel), false)
  assert.equal(pontoNoAnel(5, -1, anel), false)
})

test('buraco no polígono exclui o ponto', () => {
  const poligono = [quadrado(0, 0, 10, 10), quadrado(4, 4, 6, 6)]
  assert.equal(pontoNoPoligono(1, 1, poligono), true)
  assert.equal(pontoNoPoligono(5, 5, poligono), false)
})

test('centroide e área de um retângulo', () => {
  const { area, centro } = areaCentroideAnel(quadrado(0, 0, 4, 2))
  perto(Math.abs(area), 8)
  perto(centro[0], 2)
  perto(centro[1], 1)
})

function geojsonFalso() {
  return {
    type: 'FeatureCollection',
    features: [
      { type: 'Feature', properties: { sigla: 'AA', nome: 'Estado A' }, geometry: { type: 'Polygon', coordinates: [quadrado(-60, -10, -50, 0)] } },
      {
        type: 'Feature', properties: { sigla: 'BB', nome: 'Estado B' },
        geometry: { type: 'MultiPolygon', coordinates: [[quadrado(-50, -10, -40, 0)], [quadrado(-45, -20, -44, -19)]] },
      },
    ],
  }
}

test('prepararEstados calcula caixa e centro; estadoEm acha o estado certo', () => {
  const estados = prepararEstados(geojsonFalso())
  assert.equal(estados.length, 2)
  assert.deepEqual(estados[0].caixa, [-60, -10, -50, 0])
  perto(estados[0].centro[0], -55)
  perto(estados[0].centro[1], -5)
  assert.equal(estadoEm(estados, -55, -5).sigla, 'AA')
  assert.equal(estadoEm(estados, -45, -5).sigla, 'BB')
  assert.equal(estadoEm(estados, -44.5, -19.5).sigla, 'BB') // a ilha do MultiPolygon
  assert.equal(estadoEm(estados, -30, 0), null)
  assert.equal(estadoEm(null, -55, -5), null)
})

test('projeção: ida e volta, e proporção real (1° de longitude encolhe com a latitude)', () => {
  const grade = { lat_max: 6, lat_min: -34, lon_min: -74, lon_max: -34 }
  const p = criarProjecao(grade, 800)
  perto(p.lonParaX(-74), 0)
  perto(p.lonParaX(-34), 800)
  perto(p.latParaY(6), 0)
  perto(p.latParaY(-34), p.altura)
  perto(p.xParaLon(p.lonParaX(-50.5)), -50.5, 1e-9)
  perto(p.yParaLat(p.latParaY(-12.3)), -12.3, 1e-9)
  // Faixa de 40° x 40° em torno de -14°: mais alta que larga, na razão 1/cos(14°).
  perto(p.altura / 800, 1 / Math.cos((14 * Math.PI) / 180), 1e-9)
})
