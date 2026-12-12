import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { amostrar, fixarTempo, passoEm, velocidadeDirecao, rotuloCardeal } from '../lib/campo.js'
import {
  REGIOES, Z_MAX, Z_MIN, caixaDosEstados, criarProjecao, deslocarVista, estadoEm, limitarVista,
  vistaPadrao, vistaParaCaixa, zoomNoPonto,
} from '../lib/geo.js'
import { TEMAS, LIMITES_FAIXA, alfaChuva, coresDasFaixas, indiceFaixa } from '../lib/cores.js'
import { useMovimentoReduzido } from '../lib/dados.js'
import { msParaKmh, numero } from '../lib/formatar.js'
import { Z_MOLDURA, Z_POLOS, Z_SIGLAS, mostrarRotulosPontos, pontoVisivel, quantidadeParticulas } from '../lib/detalhe.js'

const PX_POR_MS = 0.18 // deslocamento por quadro, em pixels, para cada 1 m/s de vento
const IDADE_MAX = 90 // quadros de vida de cada partícula
const FADE = 0.07 // quanto o rastro some a cada quadro
const Z_ESTADO = 1.3 // folga ao enquadrar um estado
const Z_REGIAO = 1.12 // folga ao enquadrar uma região
const DISTANCIA_PONTO_PX = 11 // quão perto do marcador o mouse precisa estar para mostrar a dica dele

const ROTULO_TIPO = { polo_eolico: 'polo eólico', capital: 'capital', hidreletrica: 'hidrelétrica' }

// Pontos de referência que cabem na tela agora (polos eólicos com um pouco de zoom; o resto, só de perto).
function marcadoresVisiveis(pontos, proj) {
  if (!pontos) return []
  const z = proj.vista.z
  const saida = []
  for (const p of pontos) {
    if (!pontoVisivel(p.tipo, z)) continue
    const x = proj.lonParaX(p.lon)
    const y = proj.latParaY(p.lat)
    if (x < -8 || x > proj.largura + 8 || y < -8 || y > proj.altura + 8) continue
    saida.push({ ponto: p, x, y })
  }
  return saida
}

function desenharMarcador(ctx, tipo, x, y, cores) {
  ctx.beginPath()
  if (tipo === 'polo_eolico') {
    ctx.moveTo(x, y - 7)
    ctx.lineTo(x + 6, y)
    ctx.lineTo(x, y + 7)
    ctx.lineTo(x - 6, y)
    ctx.closePath()
  } else if (tipo === 'hidreletrica') {
    ctx.rect(x - 4, y - 4, 8, 8)
  } else {
    ctx.arc(x, y, 4, 0, Math.PI * 2)
  }
  ctx.lineWidth = 2.5
  ctx.strokeStyle = cores.superficie // anel da cor do fundo, para separar do mapa colorido
  ctx.stroke()
  ctx.fillStyle = cores.tinta
  ctx.fill()
}

export default function MapaVento({ campo, estados, pontos, tempo, camada, mostrarPontos = true, animar, tema }) {
  // Uma camada por vez: vento (linhas em movimento) ou chuva (cor).
  const mostrarVento = camada === 'vento'
  const mostrarChuva = camada === 'chuva'
  const caixaRef = useRef(null)
  const mapaRef = useRef(null)
  const chuvaRef = useRef(null)
  const particulasRef = useRef(null)
  const contornoRef = useRef(null)
  const tempoRef = useRef(tempo)
  const [largura, setLargura] = useState(640)
  const [dica, setDica] = useState(null)
  const movimentoReduzido = useMovimentoReduzido()

  // Vista (zoom e centro). A cópia em ref é a mais nova; os manipuladores de evento leem dela.
  const [vista, setVista] = useState(() => vistaPadrao(campo.grade))
  const vistaRef = useRef(vista)
  const aplicarVista = useCallback((v) => {
    vistaRef.current = v
    setVista(v)
  }, [])
  const animacaoRef = useRef(0)

  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  const proj = useMemo(() => criarProjecao(campo.grade, largura, vista), [campo, largura, vista])
  const projRef = useRef(proj)
  projRef.current = proj
  const altura = Math.round(proj.altura)
  const cores = TEMAS[tema]

  useEffect(() => {
    tempoRef.current = tempo
  }, [tempo])

  // Dados novos: volta para o Brasil inteiro.
  useEffect(() => {
    cancelAnimationFrame(animacaoRef.current)
    aplicarVista(vistaPadrao(campo.grade))
  }, [campo.grade, aplicarVista])

  useEffect(() => () => cancelAnimationFrame(animacaoRef.current), [])

  // Largura = o que couber, mas sem passar de ~80% da altura da janela.
  useEffect(() => {
    const el = caixaRef.current
    const aspecto = criarProjecao(campo.grade, 100).altura / 100
    const medir = () => {
      const maxPelaAltura = (window.innerHeight * 0.8) / aspecto
      setLargura(Math.max(280, Math.floor(Math.min(el.clientWidth, maxPelaAltura))))
    }
    medir()
    const ro = new ResizeObserver(medir)
    ro.observe(el)
    window.addEventListener('resize', medir)
    return () => {
      ro.disconnect()
      window.removeEventListener('resize', medir)
    }
  }, [campo])

  // Contornos, siglas e pontos (redesenhados a cada mudança de vista).
  useEffect(() => {
    const ctx = contornoRef.current.getContext('2d')
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, largura, altura)
    const z = proj.vista.z

    if (estados) {
      ctx.lineJoin = 'round'
      ctx.lineWidth = z >= 3 ? 1.2 : 0.8
      ctx.strokeStyle = cores.eixo
      ctx.fillStyle = cores.tinta
      for (const e of estados) {
        const xa = proj.lonParaX(e.caixa[0])
        const xb = proj.lonParaX(e.caixa[2])
        const ya = proj.latParaY(e.caixa[3])
        const yb = proj.latParaY(e.caixa[1])
        if (xb < 0 || xa > largura || yb < 0 || ya > altura) continue // fora da tela
        const caminho = new Path2D()
        for (const poli of e.poligonos) {
          for (const anel of poli) {
            anel.forEach(([lon, lat], i) => {
              const x = proj.lonParaX(lon)
              const y = proj.latParaY(lat)
              if (i === 0) caminho.moveTo(x, y)
              else caminho.lineTo(x, y)
            })
            caminho.closePath()
          }
        }
        ctx.globalAlpha = 0.04
        ctx.fill(caminho, 'evenodd')
        ctx.globalAlpha = 1
        ctx.stroke(caminho)
      }
      // Sigla (ou o nome, se couber): só depois de aproximar, e só nos estados grandes o bastante.
      ctx.fillStyle = cores.tintaSec
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      for (const e of z >= Z_SIGLAS ? estados : []) {
        const w = (e.caixa[2] - e.caixa[0]) * proj.kx
        const h = (e.caixa[3] - e.caixa[1]) * proj.ky
        if (w < 46 || h < 30) continue
        const x = proj.lonParaX(e.centro[0])
        const y = proj.latParaY(e.centro[1])
        if (x < 6 || x > largura - 6 || y < 6 || y > altura - 6) continue
        const nomeCabe = w >= 150 && h >= 60 && e.nome.length * 7 < w * 0.8
        ctx.font = nomeCabe
          ? '600 12px system-ui, -apple-system, "Segoe UI", sans-serif'
          : '600 11px system-ui, -apple-system, "Segoe UI", sans-serif'
        ctx.fillText(nomeCabe ? e.nome : e.sigla, x, y)
      }
    }

    // Moldura tracejada da grade fina (onde há mais detalhe), só depois de aproximar.
    const r = z >= Z_MOLDURA ? campo.regional : null
    if (r) {
      const g = r.grade
      const x0 = proj.lonParaX(g.lon_min)
      const x1 = proj.lonParaX(g.lon_max)
      const y0 = proj.latParaY(g.lat_max)
      const y1 = proj.latParaY(g.lat_min)
      if (x1 > 0 && x0 < largura && y1 > 0 && y0 < altura) {
        ctx.save()
        ctx.setLineDash([6, 5])
        ctx.lineWidth = 1
        ctx.strokeStyle = cores.tintaSec
        ctx.globalAlpha = 0.75
        ctx.strokeRect(x0, y0, x1 - x0, y1 - y0)
        ctx.restore()
        ctx.fillStyle = cores.tintaSec
        ctx.font = '11px system-ui, -apple-system, "Segoe UI", sans-serif'
        ctx.textAlign = 'left'
        ctx.textBaseline = 'alphabetic'
        ctx.fillText(`grade fina de ${numero(g.passo, 1)}°`, Math.max(x0 + 6, 6), Math.max(y0 + 14, 14))
      }
    }

    // Pontos de referência (podem ser desligados nas opções).
    const marcadores = mostrarPontos ? marcadoresVisiveis(pontos, proj) : []
    for (const m of marcadores) desenharMarcador(ctx, m.ponto.tipo, m.x, m.y, cores)
    if (mostrarRotulosPontos(z, marcadores.length)) {
      ctx.font = '600 11px system-ui, -apple-system, "Segoe UI", sans-serif'
      ctx.textAlign = 'left'
      ctx.textBaseline = 'middle'
      ctx.lineJoin = 'round'
      ctx.lineWidth = 3
      for (const m of marcadores) {
        const nome = m.ponto.nome
        ctx.strokeStyle = cores.superficie
        ctx.strokeText(nome, m.x + 10, m.y)
        ctx.fillStyle = cores.tinta
        ctx.fillText(nome, m.x + 10, m.y)
      }
    }
  }, [estados, pontos, mostrarPontos, proj, largura, altura, dpr, cores, campo])

  // Chuva + partículas de vento. Um laço só, que também acompanha o relógio (tempo) e a vista.
  useEffect(() => {
    const g = campo.grade
    const ctxChuva = chuvaRef.current.getContext('2d')
    const ctxPart = particulasRef.current.getContext('2d')
    ctxChuva.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctxPart.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctxPart.clearRect(0, 0, largura, altura)

    // --- chuva: uma imagem pequena (1 pixel por ponto da grade) esticada com suavização,
    // uma para a grade do Brasil e outra, por cima, para a grade fina (se houver).
    const [cr, cg, cb] = cores.chuva
    const camadas = [campo, ...(campo.regional ? [campo.regional] : [])].map((c, i) => {
      const mini = document.createElement('canvas')
      mini.width = c.nLon
      mini.height = c.nLat
      const ctx = mini.getContext('2d')
      return { c, mini, ctx, imagem: ctx.createImageData(c.nLon, c.nLat), recortar: i > 0 }
    })

    const desenharChuva = () => {
      ctxChuva.clearRect(0, 0, largura, altura)
      if (!mostrarChuva) return
      const p = projRef.current
      for (const { c, mini, ctx, imagem, recortar } of camadas) {
        const gr = c.grade
        const x = p.lonParaX(gr.lon_min - gr.passo / 2)
        const y = p.latParaY(gr.lat_max + gr.passo / 2)
        const w = c.nLon * gr.passo * p.kx
        const h = c.nLat * gr.passo * p.ky
        if (x > largura || x + w < 0 || y > altura || y + h < 0) continue
        const d = imagem.data
        for (let i = 0; i < c.chuvaAtual.length; i++) {
          d[i * 4] = cr
          d[i * 4 + 1] = cg
          d[i * 4 + 2] = cb
          d[i * 4 + 3] = Math.round(alfaChuva(c.chuvaAtual[i]) * 255)
        }
        ctx.putImageData(imagem, 0, 0)
        ctxChuva.save()
        if (recortar) {
          // a grade fina substitui a do Brasil na sua área, em vez de somar por cima
          ctxChuva.beginPath()
          ctxChuva.rect(x, y, w, h)
          ctxChuva.clip()
          ctxChuva.clearRect(x, y, w, h)
        }
        ctxChuva.imageSmoothingEnabled = true
        ctxChuva.imageSmoothingQuality = 'high'
        ctxChuva.drawImage(mini, x, y, w, h)
        ctxChuva.restore()
      }
    }

    // --- partículas (nascem só na parte visível, para a densidade na tela ser sempre a mesma)
    const N = quantidadeParticulas(largura, altura)
    const lon = new Float32Array(N)
    const lat = new Float32Array(N)
    const idade = new Uint8Array(N)
    const nasce = (i) => {
      const p = projRef.current
      const lonA = Math.max(g.lon_min, p.xParaLon(0))
      const lonB = Math.min(g.lon_max, p.xParaLon(largura))
      const latA = Math.max(g.lat_min, p.yParaLat(altura))
      const latB = Math.min(g.lat_max, p.yParaLat(0))
      lon[i] = lonA + Math.random() * (lonB - lonA)
      lat[i] = latA + Math.random() * (latB - latA)
      idade[i] = 0
    }
    for (let i = 0; i < N; i++) {
      nasce(i)
      idade[i] = Math.floor(Math.random() * IDADE_MAX)
    }
    const nFaixas = LIMITES_FAIXA.length + 1
    const segmentos = Array.from({ length: nFaixas }, () => new Float32Array(N * 4))
    const contagem = new Int32Array(nFaixas)
    const coresFaixas = coresDasFaixas(tema)
    const amostra = { u: 0, v: 0, chuva: 0 }

    let ultimoT = -1
    let projUsada = null
    let id = 0
    const quadro = () => {
      const proj = projRef.current
      const t = tempoRef.current
      let redesenhar = false
      if (proj !== projUsada) {
        // a vista mudou: o rastro antigo não vale mais
        projUsada = proj
        ctxPart.clearRect(0, 0, largura, altura)
        redesenhar = true
      }
      if (Math.abs(t - ultimoT) > 0.01) {
        fixarTempo(campo, t)
        ultimoT = t
        redesenhar = true
      }
      if (redesenhar) desenharChuva()

      if (mostrarVento && animar) {
        ctxPart.globalCompositeOperation = 'destination-out'
        ctxPart.fillStyle = `rgba(0,0,0,${FADE})`
        ctxPart.fillRect(0, 0, largura, altura)
        ctxPart.globalCompositeOperation = 'source-over'

        contagem.fill(0)
        for (let i = 0; i < N; i++) {
          if (!amostrar(campo, lon[i], lat[i], amostra) || ++idade[i] > IDADE_MAX) {
            nasce(i)
            continue
          }
          const x0 = proj.lonParaX(lon[i])
          const y0 = proj.latParaY(lat[i])
          if (x0 < -12 || x0 > largura + 12 || y0 < -12 || y0 > altura + 12) {
            nasce(i) // saiu da tela (arrastou ou aproximou): volta a nascer na parte visível
            continue
          }
          const faixa = indiceFaixa(Math.hypot(amostra.u, amostra.v))
          const x1 = x0 + amostra.u * PX_POR_MS
          const y1 = y0 - amostra.v * PX_POR_MS
          lon[i] = proj.xParaLon(x1)
          lat[i] = proj.yParaLat(y1)
          const k = contagem[faixa]++ * 4
          const s = segmentos[faixa]
          s[k] = x0
          s[k + 1] = y0
          s[k + 2] = x1
          s[k + 3] = y1
        }
        ctxPart.lineWidth = 1.2
        ctxPart.lineCap = 'round'
        for (let f = 0; f < nFaixas; f++) {
          if (!contagem[f]) continue
          ctxPart.strokeStyle = coresFaixas[f]
          ctxPart.beginPath()
          const s = segmentos[f]
          for (let j = 0; j < contagem[f]; j++) {
            ctxPart.moveTo(s[j * 4], s[j * 4 + 1])
            ctxPart.lineTo(s[j * 4 + 2], s[j * 4 + 3])
          }
          ctxPart.stroke()
        }
      }
      id = requestAnimationFrame(quadro)
    }

    fixarTempo(campo, tempoRef.current)
    ultimoT = tempoRef.current
    id = requestAnimationFrame(quadro)
    return () => cancelAnimationFrame(id)
  }, [campo, largura, altura, dpr, cores, tema, mostrarVento, mostrarChuva, animar])

  // ---------------------------------------------------------------- dica (tooltip)
  const calcularDica = useCallback(
    (p, x, y) => {
      const saida = { u: 0, v: 0, chuva: 0 }
      // marcador mais próximo (se o mouse estiver em cima de um)
      let alvo = null
      let melhor = DISTANCIA_PONTO_PX
      for (const m of mostrarPontos ? marcadoresVisiveis(pontos, p) : []) {
        const d = Math.hypot(m.x - x, m.y - y)
        if (d < melhor) {
          melhor = d
          alvo = m.ponto
        }
      }
      const lonP = alvo ? alvo.lon : p.xParaLon(x)
      const latP = alvo ? alvo.lat : p.yParaLat(y)
      if (!amostrar(campo, lonP, latP, saida)) return null
      const { vel, dir } = velocidadeDirecao(saida.u, saida.v)
      const extras = []
      if (alvo) extras.push(`${ROTULO_TIPO[alvo.tipo] ?? alvo.tipo}, posição aproximada`)
      extras.push(`dados em grade de ${numero(passoEm(campo, lonP, latP), 1)}°`)
      const estado = estadoEm(estados, lonP, latP)
      return {
        x, y, vel, dir, chuva: saida.chuva, extras,
        titulo: alvo ? `${alvo.nome} (${alvo.uf})` : estado?.nome ?? 'Fora do território',
      }
    },
    [campo, estados, pontos, mostrarPontos],
  )

  // ---------------------------------------------------------------- zoom e arrastar
  const cancelarAnimacao = () => cancelAnimationFrame(animacaoRef.current)

  const irPara = useCallback(
    (alvo, ms = 450) => {
      cancelAnimationFrame(animacaoRef.current)
      const ini = vistaRef.current
      if (movimentoReduzido || ms <= 0) {
        aplicarVista(alvo)
        return
      }
      const t0 = performance.now()
      const passo = (agora) => {
        const f = Math.min((agora - t0) / ms, 1)
        const k = 1 - (1 - f) ** 3
        aplicarVista(
          limitarVista(campo.grade, {
            z: ini.z * (alvo.z / ini.z) ** k,
            lonC: ini.lonC + (alvo.lonC - ini.lonC) * k,
            latC: ini.latC + (alvo.latC - ini.latC) * k,
          }),
        )
        if (f < 1) animacaoRef.current = requestAnimationFrame(passo)
      }
      animacaoRef.current = requestAnimationFrame(passo)
    },
    [campo.grade, aplicarVista, movimentoReduzido],
  )

  const zoomBotao = (fator) => {
    const v = vistaRef.current
    irPara(zoomNoPonto(campo.grade, largura, v, largura / 2, proj.altura / 2, fator), 250)
  }

  const aoEscolherLugar = (valor) => {
    if (!valor) return
    if (valor === 'brasil') return irPara(vistaPadrao(campo.grade))
    if (valor.startsWith('regiao:')) {
      const siglas = REGIOES.find(([nome]) => nome === valor.slice(7))?.[1]
      const caixa = siglas && caixaDosEstados(estados, siglas)
      if (caixa) irPara(vistaParaCaixa(campo.grade, caixa, Z_REGIAO))
      return
    }
    const e = estados?.find((x) => x.sigla === valor.slice(7))
    if (e) irPara(vistaParaCaixa(campo.grade, e.caixa, Z_ESTADO))
  }

  // Roda do mouse (ou pinça no touchpad): zoom no ponto sob o cursor. Precisa ser um ouvinte
  // "não passivo" para poder segurar a rolagem da página.
  useEffect(() => {
    const el = mapaRef.current
    const aoRolar = (e) => {
      const passo = e.deltaMode === 1 ? 0.05 : e.ctrlKey ? 0.01 : 0.0015
      const fator = Math.exp(-e.deltaY * passo)
      const v = vistaRef.current
      if (fator < 1 && v.z <= Z_MIN + 1e-9) return // já no Brasil inteiro: deixa a página rolar
      e.preventDefault()
      cancelAnimationFrame(animacaoRef.current)
      const caixa = el.getBoundingClientRect()
      const x = e.clientX - caixa.left
      const y = e.clientY - caixa.top
      const nova = zoomNoPonto(campo.grade, largura, v, x, y, fator)
      aplicarVista(nova)
      setDica(calcularDica(criarProjecao(campo.grade, largura, nova), x, y))
    }
    el.addEventListener('wheel', aoRolar, { passive: false })
    return () => el.removeEventListener('wheel', aoRolar)
  }, [campo.grade, largura, aplicarVista, calcularDica])

  const ponteiros = useRef(new Map()) // dedos/mouse apertados: id -> {x, y}
  const gesto = useRef({ mov: 0, dist: 0 })

  const posicaoNoMapa = (e) => {
    const caixa = mapaRef.current.getBoundingClientRect()
    return [e.clientX - caixa.left, e.clientY - caixa.top]
  }

  const aoPressionar = (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    cancelarAnimacao()
    ponteiros.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      /* captura é só um conforto: sem ela, arrastar para fora do mapa solta o gesto */
    }
    if (ponteiros.current.size === 1) gesto.current.mov = 0
    if (ponteiros.current.size === 2) {
      const [a, b] = [...ponteiros.current.values()]
      gesto.current.dist = Math.hypot(a.x - b.x, a.y - b.y)
    }
    const [x, y] = posicaoNoMapa(e)
    setDica(calcularDica(projRef.current, x, y))
  }

  const aoMover = (e) => {
    const pts = ponteiros.current
    const [x, y] = posicaoNoMapa(e)
    if (!pts.has(e.pointerId)) {
      if (pts.size === 0) setDica(calcularDica(projRef.current, x, y)) // só passando o mouse
      return
    }
    const ant = pts.get(e.pointerId)
    const dx = e.clientX - ant.x
    const dy = e.clientY - ant.y
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY })
    gesto.current.mov += Math.abs(dx) + Math.abs(dy)
    if (gesto.current.mov > 3) setDica(null)

    if (pts.size === 1) {
      aplicarVista(deslocarVista(campo.grade, largura, vistaRef.current, dx, dy))
    } else if (pts.size === 2) {
      // pinça: aproxima/afasta no ponto médio dos dois dedos, e acompanha o movimento dele
      const [a, b] = [...pts.values()]
      const dist = Math.hypot(a.x - b.x, a.y - b.y)
      const caixa = mapaRef.current.getBoundingClientRect()
      const mx = (a.x + b.x) / 2 - caixa.left
      const my = (a.y + b.y) / 2 - caixa.top
      let v = vistaRef.current
      if (gesto.current.dist > 0 && dist > 0) {
        v = zoomNoPonto(campo.grade, largura, v, mx, my, dist / gesto.current.dist)
      }
      gesto.current.dist = dist
      aplicarVista(deslocarVista(campo.grade, largura, v, dx / 2, dy / 2))
    }
  }

  const aoSoltar = (e) => {
    ponteiros.current.delete(e.pointerId)
    gesto.current.dist = 0
    if (e.pointerType === 'touch') setDica(null)
  }

  const aoDuploClique = (e) => {
    const [x, y] = posicaoNoMapa(e)
    irPara(zoomNoPonto(campo.grade, largura, vistaRef.current, x, y, 2), 300)
  }

  const aoTeclar = (e) => {
    const v = vistaRef.current
    const passo = 60
    const andar = (dx, dy) => {
      e.preventDefault()
      aplicarVista(deslocarVista(campo.grade, largura, v, dx, dy))
    }
    switch (e.key) {
      case '+':
      case '=':
        e.preventDefault()
        return zoomBotao(1.5)
      case '-':
      case '_':
        e.preventDefault()
        return zoomBotao(1 / 1.5)
      case '0':
      case 'Home':
        e.preventDefault()
        return irPara(vistaPadrao(campo.grade))
      case 'ArrowLeft':
        return andar(passo, 0)
      case 'ArrowRight':
        return andar(-passo, 0)
      case 'ArrowUp':
        return andar(0, passo)
      case 'ArrowDown':
        return andar(0, -passo)
      default:
    }
  }

  const estadosOrdenados = useMemo(
    () => (estados ? [...estados].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')) : []),
    [estados],
  )
  const noInicio = vista.z <= Z_MIN + 1e-9
  const temPontos = pontos && pontos.length > 0
  const rotulo =
    'Mapa interativo do Brasil com o vento em movimento e a chuva prevista. Role para aproximar e arraste para mover; ' +
    'com o foco no mapa, use as setas para mover e os sinais de mais e menos para o zoom. ' +
    'A tabela ao lado traz os valores por estado.'

  return (
    <div className="mapa-bloco">
      <div className="mapa-barra" role="group" aria-label="Zoom e navegação do mapa">
        <select
          className="seletor"
          aria-label="Ir para uma região ou estado"
          value=""
          onChange={(e) => aoEscolherLugar(e.target.value)}
          disabled={!estados}
        >
          <option value="" disabled>
            Ir para…
          </option>
          <option value="brasil">Brasil inteiro</option>
          <optgroup label="Regiões">
            {REGIOES.map(([nome]) => (
              <option key={nome} value={`regiao:${nome}`}>
                {nome}
              </option>
            ))}
          </optgroup>
          <optgroup label="Estados">
            {estadosOrdenados.map((e) => (
              <option key={e.sigla} value={`estado:${e.sigla}`}>
                {e.nome}
              </option>
            ))}
          </optgroup>
        </select>
        <button type="button" className="botao botao-icone" onClick={() => zoomBotao(1.6)} disabled={vista.z >= Z_MAX - 1e-9} aria-label="Aproximar">
          +
        </button>
        <button type="button" className="botao botao-icone" onClick={() => zoomBotao(1 / 1.6)} disabled={noInicio} aria-label="Afastar">
          −
        </button>
        <button type="button" className="botao" onClick={() => irPara(vistaPadrao(campo.grade))} disabled={noInicio}>
          Brasil inteiro
        </button>
      </div>

      <div ref={caixaRef} className="mapa-caixa">
        <div
          ref={mapaRef}
          className="mapa"
          style={{ width: largura, height: altura, touchAction: noInicio ? 'pan-y' : 'none' }}
          data-zoom={vista.z.toFixed(2)}
          tabIndex={0}
          role="group"
          aria-roledescription="mapa interativo"
          aria-label={rotulo}
          onPointerDown={aoPressionar}
          onPointerMove={aoMover}
          onPointerUp={aoSoltar}
          onPointerCancel={aoSoltar}
          onPointerLeave={(e) => {
            if (!ponteiros.current.has(e.pointerId)) setDica(null)
          }}
          onDoubleClick={aoDuploClique}
          onKeyDown={aoTeclar}
        >
          {[chuvaRef, particulasRef, contornoRef].map((r, i) => (
            <canvas
              key={i}
              ref={r}
              width={Math.round(largura * dpr)}
              height={Math.round(altura * dpr)}
              style={{ width: largura, height: altura }}
            />
          ))}
          {dica && (
            <div
              className="dica"
              style={{ left: Math.min(dica.x + 14, largura - 190), top: Math.max(dica.y - 8, 0) }}
            >
              <div className="dica-titulo">{dica.titulo}</div>
              <div className="dica-valor">
                {numero(dica.vel)} m/s <span>({numero(msParaKmh(dica.vel), 0)} km/h)</span>
              </div>
              <div className="dica-linha">
                {dica.dir === null ? 'calmo' : `vindo de ${rotuloCardeal(dica.dir)} (${numero(dica.dir, 0)}°)`}
              </div>
              <div className="dica-linha">chuva {numero(dica.chuva, 1)} mm na hora</div>
              {dica.extras.map((t) => (
                <div key={t} className="dica-linha dica-pequena">
                  {t}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      {campo.avisoRegional && <p className="nota" role="status">{campo.avisoRegional}</p>}
      <Legenda
        tema={tema} camada={camada} altura={campo.alturaVento}
        mostrarPontos={Boolean(temPontos && mostrarPontos && vista.z >= Z_POLOS)}
      />
    </div>
  )
}

// Só a legenda da camada que está na tela. A dos pontos de referência só aparece quando eles aparecem.
function Legenda({ tema, camada, altura, mostrarPontos }) {
  const t = TEMAS[tema]
  const gradienteVento = `linear-gradient(to right, ${t.vento.map(([v, c]) => `${c} ${(v / 15) * 100}%`).join(', ')})`
  const [r, g, b] = t.chuva
  const paradasChuva = [0.1, 0.5, 1, 2, 3, 4.5, 6]
    .map((mm) => `rgba(${r},${g},${b},${alfaChuva(mm).toFixed(2)}) ${(mm / 6) * 100}%`)
    .join(', ')
  return (
    <div className="legendas">
      {camada === 'vento' && (
        <div className="legenda">
          <div className="legenda-titulo">Vento{altura ? ` a ${altura} m` : ''}, m/s</div>
          <div className="legenda-barra" style={{ background: gradienteVento }} />
          <div className="legenda-ticks">
            <span>0</span>
            <span>5</span>
            <span>10</span>
            <span>15+</span>
          </div>
        </div>
      )}
      {camada === 'chuva' && (
        <div className="legenda">
          <div className="legenda-titulo">Chuva na hora, mm</div>
          <div
            className="legenda-barra"
            style={{ background: `linear-gradient(to right, ${paradasChuva})`, boxShadow: `inset 0 0 0 1px ${t.grade}` }}
          />
          <div className="legenda-ticks">
            <span>0</span>
            <span>2</span>
            <span>4</span>
            <span>6+</span>
          </div>
        </div>
      )}
      {mostrarPontos && (
        <div className="legenda legenda-pontos">
          <div className="legenda-titulo">Pontos de referência (posições aproximadas)</div>
          <ul className="chaves">
            <li><span aria-hidden="true">◆</span> polo eólico</li>
            <li><span aria-hidden="true">●</span> capital</li>
            <li><span aria-hidden="true">■</span> hidrelétrica</li>
          </ul>
        </div>
      )}
    </div>
  )
}
