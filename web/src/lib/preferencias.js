// Pequenas preferências da pessoa neste navegador (por exemplo, se ela já fechou a introdução).
// O armazenamento do navegador pode estar bloqueado ou cheio; nesse caso tudo continua funcionando,
// só não lembra da escolha na próxima visita.

const CHAVE_INTRO = 'alisio:introducao'

export function lerIntroFechada(armazenamento = globalThis.localStorage) {
  try {
    return armazenamento?.getItem(CHAVE_INTRO) === 'fechada'
  } catch {
    return false
  }
}

export function gravarIntroFechada(fechada, armazenamento = globalThis.localStorage) {
  try {
    if (fechada) armazenamento?.setItem(CHAVE_INTRO, 'fechada')
    else armazenamento?.removeItem(CHAVE_INTRO)
  } catch {
    /* sem armazenamento: só não lembra */
  }
}
