import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { amostrar, amostrarHora, criarCampo, fixarTempo, rotuloCardeal, velocidadeDirecao } from '../src/lib/campo.js'

const perto = (a, b, tol = 1e-4) => assert.ok(Math.abs(a - b) <= tol, `${a} != ${b} (tol ${tol})`)

// Mesmos casos de tests/test_vento.py: o front e o ETL têm que concordar.
test('velocidadeDirecao: direções cardeais (de onde o vento vem)', () => {
  const casos = [
    [0, -10, 0], // sopra para o sul => vem do norte
    [-10, 0, 90], // sopra para o oeste => vem do leste
    [0, 10, 180],
    [10, 0, 270],
  ]
  for (const [u, v, dirEsperada] of casos) {
    const r = velocidadeDirecao(u, v)
    perto(r.vel, 10)
    perto(r.dir, dirEsperada, 1e-9)
  }
})

test('velocidadeDirecao: calmo não tem direção', () => {
  assert.deepEqual(velocidadeDirecao(0, 0), { vel: 0, dir: null })
})

test('rotuloCardeal usa L e O (português)', () => {
  assert.equal(rotuloCardeal(0), 'N')
  assert.equal(rotuloCardeal(90), 'L')
  assert.equal(rotuloCardeal(270), 'O')
  assert.equal(rotuloCardeal(44), 'NE')
  assert.equal(rotuloCardeal(359), 'N')
  assert.equal(rotuloCardeal(225), 'SO')
})

function dadosPequenos() {
  // grade 3x3: lat 6, -14, -34; lon -74, -54, -34. u = índice da linha (0 no norte).
  const grade = { lat_max: 6, lat_min: -34, lon_min: -74, lon_max: -34, passo: 20, n_lat: 3, n_lon: 3 }
  const linha = (f) => Array.from({ length: 9 }, (_, i) => f(Math.floor(i / 3), i % 3))
  return {
    grade,
    horas: ['2026-12-11T00:00', '2026-12-11T01:00'],
    u: [linha((r) => r), linha((r) => r + 10)],
    v: [linha(() => 0), linha(() => 0)],
    chuva_mm: [linha(() => 1), linha(() => 3)],
    altura_vento_m: 120,
  }
}

test('ordem da grade: linha 0 é o norte, coluna 0 é o oeste', () => {
  const campo = criarCampo(dadosPequenos())
  const s = { u: 0, v: 0, chuva: 0 }
  assert.ok(amostrar(campo, -74, 6, s))
  perto(s.u, 0)
  assert.ok(amostrar(campo, -74, -34, s))
  perto(s.u, 2)
})

test('interpolação bilinear no centro de uma célula', () => {
  const campo = criarCampo(dadosPequenos())
  const s = { u: 0, v: 0, chuva: 0 }
  assert.ok(amostrar(campo, -64, -4, s)) // meio entre linhas 0 e 1
  perto(s.u, 0.5)
})

test('fora da grade devolve false', () => {
  const campo = criarCampo(dadosPequenos())
  const s = { u: 0, v: 0, chuva: 0 }
  assert.equal(amostrar(campo, -80, 0, s), false)
  assert.equal(amostrar(campo, -50, 10, s), false)
  assert.equal(amostrar(campo, -33.9, 0, s), false)
})

test('interpolação no tempo entre duas horas', () => {
  const campo = criarCampo(dadosPequenos())
  const s = { u: 0, v: 0, chuva: 0 }
  fixarTempo(campo, 0.5)
  amostrar(campo, -74, 6, s)
  perto(s.u, 5) // entre 0 (hora 0) e 10 (hora 1)
  perto(s.chuva, 2)
  fixarTempo(campo, 99) // além do fim: fica na última hora
  amostrar(campo, -74, 6, s)
  perto(s.u, 10)
})

test('amostrarHora não mexe no estado do campo', () => {
  const campo = criarCampo(dadosPequenos())
  fixarTempo(campo, 0)
  const s = { u: 0, v: 0, chuva: 0 }
  amostrarHora(campo, 1, -74, 6, s)
  perto(s.u, 10)
  amostrar(campo, -74, 6, s) // continua na hora 0
  perto(s.u, 0)
})

test('tamanhos inconsistentes são recusados', () => {
  const ruim = dadosPequenos()
  ruim.u[0] = ruim.u[0].slice(1)
  assert.throws(() => criarCampo(ruim), /tamanho/)
  const ruim2 = dadosPequenos()
  ruim2.v = ruim2.v.slice(1)
  assert.throws(() => criarCampo(ruim2), /horas/)
})

// Contrato Python -> JS: o arquivo foi gerado por etl.vento_grade.montar_json.
test('fixture gerada pelo ETL em Python é lida de volta com a mesma velocidade e direção', () => {
  const dados = JSON.parse(readFileSync(new URL('./fixtures/grade_python.json', import.meta.url), 'utf8'))
  const campo = criarCampo(dados)
  assert.equal(campo.alturaVento, 120)
  const { lats, lons } = { lats: [6, -14, -34], lons: [-74, -54, -34] }
  const s = { u: 0, v: 0, chuva: 0 }
  let i = 0
  for (const la of lats) {
    for (const lo of lons) {
      assert.ok(amostrarHora(campo, 0, lo, la, s))
      const { vel, dir } = velocidadeDirecao(s.u, s.v)
      perto(vel, 2 + i, 0.02)
      if (vel > 0) perto(dir, (45 * i) % 360, 0.5) // i = 0 tem direção 0 e velocidade 2
      perto(s.chuva, 0.5 * i, 0.01)
      i++
    }
  }
})

test('ponto sem dado (null) vira calmo, sem quebrar', () => {
  const dados = JSON.parse(readFileSync(new URL('./fixtures/grade_python.json', import.meta.url), 'utf8'))
  assert.equal(dados.u[1][4], null)
  const campo = criarCampo(dados)
  const s = { u: 1, v: 1, chuva: 1 }
  amostrarHora(campo, 1, -54, -14, s) // o ponto central, na hora 1
  perto(s.u, 0)
  perto(s.v, 0)
})
