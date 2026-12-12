import { useEffect, useState } from 'react'

// Carrega um JSON da pasta /data. Distingue três situações:
//   ausente  o arquivo ainda não foi gerado (o servidor responde 404 ou devolve a página HTML)
//   erro     rede caiu, JSON quebrado, servidor com problema
//   ok       dados prontos
export async function carregarJSON(url) {
  let resposta
  try {
    resposta = await fetch(url, { cache: 'no-cache' })
  } catch {
    return { estado: 'erro', mensagem: 'Não consegui acessar o servidor. Confira a conexão.' }
  }
  if (resposta.status === 404) return { estado: 'ausente' }
  if (!resposta.ok) return { estado: 'erro', mensagem: `O servidor respondeu ${resposta.status}.` }

  const texto = await resposta.text()
  // Em modo SPA, um arquivo inexistente volta como index.html com status 200.
  if (texto.trimStart().startsWith('<')) return { estado: 'ausente' }
  try {
    return { estado: 'ok', dados: JSON.parse(texto) }
  } catch {
    return { estado: 'erro', mensagem: 'O arquivo existe, mas não é um JSON válido.' }
  }
}

export function useDados(url) {
  const [resultado, setResultado] = useState({ estado: 'carregando' })
  useEffect(() => {
    let vivo = true
    carregarJSON(url).then((r) => {
      if (vivo) setResultado(r)
    })
    return () => {
      vivo = false
    }
  }, [url])
  return resultado
}

// 'claro' | 'escuro', seguindo a preferência do sistema.
export function useTema() {
  const consulta = '(prefers-color-scheme: dark)'
  const [escuro, setEscuro] = useState(() => window.matchMedia(consulta).matches)
  useEffect(() => {
    const m = window.matchMedia(consulta)
    const aoMudar = (e) => setEscuro(e.matches)
    m.addEventListener('change', aoMudar)
    return () => m.removeEventListener('change', aoMudar)
  }, [])
  return escuro ? 'escuro' : 'claro'
}

export function useMovimentoReduzido() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}
