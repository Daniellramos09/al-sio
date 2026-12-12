import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  LIMITES_FAIXA, TEMAS, alfaChuva, coresDasFaixas, corVento, indiceFaixa, luminancia,
} from '../src/lib/cores.js'
import { comSinal, horaLocal, idadeEmHoras, mesAno, numero } from '../src/lib/formatar.js'

test('rampa de vento: no claro a magnitude escurece, no escuro ela clareia', () => {
  const velocidades = [0, 2, 4, 6, 9, 12, 15, 20]
  const claro = velocidades.map((v) => luminancia(corVento(v, 'claro')))
  const escuro = velocidades.map((v) => luminancia(corVento(v, 'escuro')))
  for (let i = 1; i < velocidades.length; i++) {
    assert.ok(claro[i] <= claro[i - 1] + 1e-9, `claro não decresce em ${velocidades[i]} m/s`)
    assert.ok(escuro[i] >= escuro[i - 1] - 1e-9, `escuro não cresce em ${velocidades[i]} m/s`)
  }
  assert.ok(claro[0] > claro.at(-1))
  assert.ok(escuro.at(-1) > escuro[0])
})

test('corVento: extremos usam as paradas da paleta', () => {
  assert.equal(corVento(0, 'claro'), TEMAS.claro.vento[0][1])
  assert.equal(corVento(99, 'claro'), TEMAS.claro.vento.at(-1)[1])
  assert.equal(corVento(-3, 'escuro'), TEMAS.escuro.vento[0][1])
})

test('faixas de velocidade cobrem tudo e batem com as cores', () => {
  assert.equal(indiceFaixa(0), 0)
  assert.equal(indiceFaixa(LIMITES_FAIXA[0]), 1)
  assert.equal(indiceFaixa(100), LIMITES_FAIXA.length)
  for (const tema of ['claro', 'escuro']) assert.equal(coresDasFaixas(tema).length, LIMITES_FAIXA.length + 1)
})

test('alfaChuva: garoa some, chuva forte satura sem passar de 0,85', () => {
  assert.equal(alfaChuva(0), 0)
  assert.equal(alfaChuva(0.05), 0)
  assert.ok(alfaChuva(0.5) > 0)
  assert.ok(alfaChuva(2) > alfaChuva(0.5))
  assert.equal(alfaChuva(500), 0.85)
  assert.equal(alfaChuva(NaN), 0)
})

test('formatação pt-BR', () => {
  assert.equal(numero(3.14159, 1), '3,1')
  assert.equal(numero(null), '–')
  assert.equal(comSinal(2.46), '+2,5')
  assert.equal(comSinal(-0.8), '−0,8')
  assert.equal(comSinal(0), '0,0')
  assert.equal(comSinal(0.04), '0,0') // arredonda para zero: sem sinal
  assert.equal(mesAno('2026-11'), 'nov/2026')
})

test('horaLocal converte UTC para o horário de Brasília (UTC-3)', () => {
  const texto = horaLocal('2026-12-11T14:00')
  assert.match(texto, /11:00/)
  assert.match(texto, /11\/12/)
  // virada de dia: 02:00 UTC é 23:00 do dia anterior em Brasília
  assert.match(horaLocal('2026-12-11T02:00'), /10\/12.*23:00/)
})

test('idadeEmHoras', () => {
  const agora = new Date('2026-12-11T15:00:00Z')
  assert.equal(idadeEmHoras('2026-12-11T12:00Z', agora), 3)
})
