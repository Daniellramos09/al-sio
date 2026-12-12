import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  MAX_PARTICULAS, MIN_PARTICULAS, Z_MOLDURA, Z_PONTOS_TODOS, Z_POLOS, Z_ROTULOS_PONTOS, Z_SIGLAS,
  mostrarRotulosPontos, nivelDeDetalhe, pontoVisivel, quantidadeParticulas,
} from '../src/lib/detalhe.js'
import { gravarIntroFechada, lerIntroFechada } from '../src/lib/preferencias.js'

test('com o Brasil inteiro na tela não aparece nenhum detalhe extra', () => {
  assert.deepEqual(nivelDeDetalhe(1), { siglas: false, moldura: false, polos: false, pontosTodos: false })
  assert.equal(pontoVisivel('polo_eolico', 1), false)
  assert.equal(pontoVisivel('capital', 1), false)
})

test('os detalhes entram em ordem conforme o zoom aumenta', () => {
  assert.ok(Z_SIGLAS <= Z_POLOS && Z_POLOS < Z_PONTOS_TODOS && Z_PONTOS_TODOS <= Z_ROTULOS_PONTOS)
  assert.equal(Z_MOLDURA, Z_SIGLAS)
  const n = nivelDeDetalhe(2)
  assert.deepEqual(n, { siglas: true, moldura: true, polos: true, pontosTodos: false })
  assert.equal(pontoVisivel('polo_eolico', 2), true)
  assert.equal(pontoVisivel('hidreletrica', 2), false)
  assert.equal(pontoVisivel('hidreletrica', 2.5), true)
  assert.equal(pontoVisivel('capital', 14), true)
})

test('limites são inclusivos: no zoom exato o detalhe já aparece', () => {
  assert.equal(nivelDeDetalhe(Z_SIGLAS).siglas, true)
  assert.equal(nivelDeDetalhe(Z_SIGLAS - 0.01).siglas, false)
  assert.equal(pontoVisivel('polo_eolico', Z_POLOS), true)
  assert.equal(pontoVisivel('polo_eolico', Z_POLOS - 0.01), false)
})

test('nomes dos pontos: sempre de perto; um pouco antes só se houver poucos na tela', () => {
  assert.equal(mostrarRotulosPontos(3, 200), true)
  assert.equal(mostrarRotulosPontos(2.2, 5), true)
  assert.equal(mostrarRotulosPontos(2.2, 40), false)
  assert.equal(mostrarRotulosPontos(1.5, 1), false)
})

test('quantidade de partículas cresce com a área, com piso e teto', () => {
  assert.equal(quantidadeParticulas(100, 100), MIN_PARTICULAS)
  assert.equal(quantidadeParticulas(5000, 5000), MAX_PARTICULAS)
  const a = quantidadeParticulas(640, 640)
  const b = quantidadeParticulas(900, 900)
  assert.ok(a > MIN_PARTICULAS && b > a && b <= MAX_PARTICULAS)
  // bem menos densa que a versão anterior (área / 150, até 5500)
  assert.ok(a < Math.round((640 * 640) / 150))
})

function armazenamentoFalso() {
  const m = new Map()
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }
}

test('a introdução fechada é lembrada e pode ser reaberta', () => {
  const arm = armazenamentoFalso()
  assert.equal(lerIntroFechada(arm), false)
  gravarIntroFechada(true, arm)
  assert.equal(lerIntroFechada(arm), true)
  gravarIntroFechada(false, arm)
  assert.equal(lerIntroFechada(arm), false)
})

test('armazenamento bloqueado ou ausente não quebra nada', () => {
  const quebrado = { getItem: () => { throw new Error('bloqueado') }, setItem: () => { throw new Error('cheio') }, removeItem: () => { throw new Error('x') } }
  assert.equal(lerIntroFechada(quebrado), false)
  assert.doesNotThrow(() => gravarIntroFechada(true, quebrado))
  assert.doesNotThrow(() => gravarIntroFechada(false, quebrado))
  assert.equal(lerIntroFechada(undefined), false)
  assert.doesNotThrow(() => gravarIntroFechada(true, undefined))
})
