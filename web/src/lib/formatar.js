import { FUSO_LOCAL } from '../config.js'

const MENOS = '−' // sinal de menos tipográfico

export function numero(x, casas = 1) {
  if (x === null || x === undefined || Number.isNaN(x)) return '–'
  return x.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas })
}

// +2,5 / −0,8 (com sinal explícito)
export function comSinal(x, casas = 1) {
  if (x === null || x === undefined || Number.isNaN(x)) return '–'
  const abs = numero(Math.abs(x), casas)
  if (Math.abs(x) < 0.5 * 10 ** -casas) return abs
  return (x > 0 ? '+' : MENOS) + abs
}

export const msParaKmh = (ms) => ms * 3.6

const fmtHora = new Intl.DateTimeFormat('pt-BR', {
  weekday: 'short',
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: FUSO_LOCAL,
})

// "2026-12-11T14:00" (UTC, sem sufixo) -> "sex., 11/12, 11:00" no horário de Brasília
export function horaLocal(isoUtc) {
  const data = new Date(isoUtc.endsWith('Z') ? isoUtc : `${isoUtc}Z`)
  return fmtHora.format(data)
}

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
// "2026-11" -> "nov/2026"
export function mesAno(aaaaMm) {
  const [a, m] = aaaaMm.split('-')
  return `${MESES[Number(m) - 1]}/${a}`
}

// Idade em horas de um carimbo "AAAA-MM-DDTHH:MMZ"
export function idadeEmHoras(isoZ, agora = new Date()) {
  return (agora.getTime() - new Date(isoZ).getTime()) / 3.6e6
}
