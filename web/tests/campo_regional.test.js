import { test } from 'node:test'
import assert from 'node:assert/strict'
import { amostrar, amostrarHora, criarCampo, fixarTempo, passoEm } from '../src/lib/campo.js'

const perto = (a, b, tol = 1e-4) => assert.ok(Math.abs(a - b) <= tol, `${a} != ${b} (tol ${tol})`)
const HORAS = ['2026-12-11T00:00', '2026-12-11T01:00']

// Grade constante: todos os pontos com o mesmo (u, v, chuva) nas duas horas.
function grade(g, u, v, chuva, horas = HORAS) {
  const n = g.n_lat * g.n_lon
  const cheia = (x) => Array.from({ length: n }, () => x)
  return { grade: g, horas, u: horas.map(() => cheia(u)), v: horas.map(() => cheia(v)), chuva_mm: horas.map(() => cheia(chuva)) }
}
const BRASIL = { lat_max: 6, lat_min: -34, lon_min: -74, lon_max: -34, passo: 2, n_lat: 21, n_lon: 21 }
const NORDESTE = { lat_max: -1, lat_min: -18, lon_min: -49, lon_max: -34, passo: 0.5, n_lat: 35, n_lon: 31 }

test('dentro da grade fina vale a grade fina; fora, a do Brasil', () => {
  const campo = criarCampo(grade(BRASIL, -5, 0, 1), grade(NORDESTE, -9, 2, 4))
  assert.ok(campo.regional)
  assert.equal(campo.avisoRegional, null)
  const s = { u: 0, v: 0, chuva: 0 }
  assert.equal(amostrar(campo, -38, -6, s), true) // dentro do Nordeste
  perto(s.u, -9)
  perto(s.chuva, 4)
  assert.equal(amostrar(campo, -60, -20, s), true) // fora
  perto(s.u, -5)
  perto(s.chuva, 1)
  assert.equal(amostrar(campo, 10, 10, s), false) // fora das duas
})

test('amostrarHora também prefere a grade fina', () => {
  const campo = criarCampo(grade(BRASIL, -5, 0, 1), grade(NORDESTE, -9, 2, 4))
  const s = { u: 0, v: 0, chuva: 0 }
  assert.equal(amostrarHora(campo, 1, -38, -6, s), true)
  perto(s.u, -9)
})

test('passoEm diz qual grade responde', () => {
  const campo = criarCampo(grade(BRASIL, 0, 0, 0), grade(NORDESTE, 0, 0, 0))
  assert.equal(passoEm(campo, -38, -6), 0.5)
  assert.equal(passoEm(campo, -60, -20), 2)
  assert.equal(passoEm(criarCampo(grade(BRASIL, 0, 0, 0)), -38, -6), 2)
})

test('fixarTempo avança as duas grades juntas', () => {
  const b = grade(BRASIL, 0, 0, 0)
  const r = grade(NORDESTE, 0, 0, 0)
  r.u[1] = r.u[1].map(() => 10) // na hora 1 o Nordeste tem u = 10
  const campo = criarCampo(b, r)
  fixarTempo(campo, 0.5)
  const s = { u: 0, v: 0, chuva: 0 }
  amostrar(campo, -38, -6, s)
  perto(s.u, 5)
})

test('horas diferentes: a grade fina é ignorada e o motivo fica registrado', () => {
  const campo = criarCampo(grade(BRASIL, -5, 0, 1), grade(NORDESTE, -9, 2, 4, ['2026-12-11T02:00', '2026-12-11T03:00']))
  assert.equal(campo.regional, null)
  assert.match(campo.avisoRegional, /outra janela de horas/)
  const s = { u: 0, v: 0, chuva: 0 }
  amostrar(campo, -38, -6, s)
  perto(s.u, -5) // responde a grade do Brasil
})

test('grade fina quebrada: ignorada com aviso, o mapa continua', () => {
  const quebrada = grade(NORDESTE, -9, 2, 4)
  quebrada.u[0] = [1, 2, 3]
  const campo = criarCampo(grade(BRASIL, -5, 0, 1), quebrada)
  assert.equal(campo.regional, null)
  assert.match(campo.avisoRegional, /formato inesperado/)
})

test('sem grade fina, tudo igual a antes', () => {
  const campo = criarCampo(grade(BRASIL, -5, 0, 1))
  assert.equal(campo.regional, null)
  assert.equal(campo.avisoRegional, null)
})
