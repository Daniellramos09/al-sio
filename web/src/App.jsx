import { useEffect, useMemo, useState } from 'react'
import {
  ATRIBUICAO, AVISO_INVESTIMENTO, NOME_PROJETO, URL_ENSO, URL_ESTADOS, URL_GRADE, URL_GRADE_NORDESTE, URL_PONTOS,
} from './config.js'
import { criarCampo } from './lib/campo.js'
import { prepararEstados } from './lib/geo.js'
import { horaLocal, idadeEmHoras, numero } from './lib/formatar.js'
import { useDados, useMovimentoReduzido, useTema } from './lib/dados.js'
import { lerIntroFechada, gravarIntroFechada } from './lib/preferencias.js'
import MapaVento from './components/MapaVento.jsx'
import Enso from './components/Enso.jsx'
import TabelaEstados from './components/TabelaEstados.jsx'
import PainelAcoes from './components/PainelAcoes.jsx'
import Sobre from './components/Sobre.jsx'
import Introducao from './components/Introducao.jsx'
import Guia from './components/Guia.jsx'
import ComoFunciona from './components/ComoFunciona.jsx'

const ABAS = [
  ['mapa', 'Mapa'],
  ['como', 'Como funciona'],
  ['acoes', 'Painel de ações'],
  ['sobre', 'Sobre os dados'],
]
const CAMADAS = [
  ['vento', 'Vento'],
  ['chuva', 'Chuva'],
]
const VELOCIDADES = [
  [1, '1 h por segundo'],
  [3, '3 h por segundo'],
  [6, '6 h por segundo'],
]
const HORAS_PARA_AVISAR_DADO_VELHO = 12

function SemDados({ arquivo, comando }) {
  return (
    <section className="cartao vazio">
      <h2 className="cartao-titulo">Ainda não há dados aqui</h2>
      <p>O site lê arquivos gerados pelo ETL em Python, e <code>{arquivo}</code> ainda não existe.</p>
      <pre><code>{comando}</code></pre>
      <p className="nota">Depois de rodar, recarregue a página. Nenhum dado de exemplo é inventado: sem arquivo, o site mostra só este aviso.</p>
    </section>
  )
}

export default function App() {
  const tema = useTema()
  const movimentoReduzido = useMovimentoReduzido()
  const [aba, setAba] = useState('mapa')

  const grade = useDados(URL_GRADE)
  const gradeNE = useDados(URL_GRADE_NORDESTE)
  const pontosRaw = useDados(URL_PONTOS)
  const enso = useDados(URL_ENSO)
  const estadosRaw = useDados(URL_ESTADOS)

  const [camada, setCamada] = useState('vento') // uma camada por vez, para o mapa não ficar carregado
  const [mostrarPontos, setMostrarPontos] = useState(true)
  const [animar, setAnimar] = useState(!movimentoReduzido)
  const [introAberta, setIntroAberta] = useState(() => !lerIntroFechada())
  const [tocando, setTocando] = useState(false)
  const [velocidade, setVelocidade] = useState(3)
  const [tempo, setTempo] = useState(0)

  useEffect(() => {
    document.documentElement.dataset.tema = tema
  }, [tema])

  // A grade fina do Nordeste é opcional: sem o arquivo, o mapa funciona só com a grade do Brasil.
  const { campo, erroCampo } = useMemo(() => {
    if (grade.estado !== 'ok' || gradeNE.estado === 'carregando') return { campo: null, erroCampo: null }
    try {
      return { campo: criarCampo(grade.dados, gradeNE.estado === 'ok' ? gradeNE.dados : null), erroCampo: null }
    } catch (e) {
      return { campo: null, erroCampo: e.message }
    }
  }, [grade, gradeNE])

  const pontos = useMemo(
    () => (pontosRaw.estado === 'ok' && Array.isArray(pontosRaw.dados.pontos) ? pontosRaw.dados.pontos : null),
    [pontosRaw],
  )

  const estados = useMemo(() => {
    if (estadosRaw.estado !== 'ok') return null
    try {
      return prepararEstados(estadosRaw.dados)
    } catch {
      return null
    }
  }, [estadosRaw])

  // Relógio da reprodução: avança `velocidade` horas por segundo e volta ao começo no fim.
  useEffect(() => {
    if (!tocando || !campo) return
    const maximo = campo.nHoras - 1
    let anterior = performance.now()
    let id = 0
    const passo = (agora) => {
      const dt = (agora - anterior) / 1000
      anterior = agora
      setTempo((t) => {
        const proximo = t + dt * velocidade
        return proximo > maximo ? 0 : proximo
      })
      id = requestAnimationFrame(passo)
    }
    id = requestAnimationFrame(passo)
    return () => cancelAnimationFrame(id)
  }, [tocando, velocidade, campo])

  const mudarIntro = (aberta) => {
    setIntroAberta(aberta)
    gravarIntroFechada(!aberta)
  }

  const hora = campo ? Math.round(tempo) : 0
  const geradoEm = grade.estado === 'ok' ? grade.dados.gerado_em : null
  const idade = geradoEm ? idadeEmHoras(geradoEm) : null
  const dadosDeTeste = [grade, enso].some((d) => d.estado === 'ok' && String(d.dados.fonte).includes('SINTETICO'))

  return (
    <div className="app">
      <header className="topo">
        <div>
          <h1>{NOME_PROJETO}</h1>
          <p className="tagline">Vento, chuva e El Niño no Brasil, com dados abertos</p>
        </div>
        <nav className="abas" role="tablist" aria-label="Seções">
          {ABAS.map(([id, nome]) => (
            <button key={id} role="tab" aria-selected={aba === id} className={aba === id ? 'aba ativa' : 'aba'} onClick={() => setAba(id)}>
              {nome}
            </button>
          ))}
        </nav>
      </header>

      {dadosDeTeste && (
        <div className="faixa faixa-teste" role="alert">
          DADOS DE TESTE: estes valores são sintéticos e não representam o tempo real.
        </div>
      )}
      {idade !== null && idade > HORAS_PARA_AVISAR_DADO_VELHO && (
        <div className="faixa" role="status">
          Os dados de vento foram gerados há {numero(idade, 0)} h. Rode o ETL de novo para atualizar.
        </div>
      )}

      <main>
        {aba === 'mapa' && (
          <>
            {(grade.estado === 'carregando' || (grade.estado === 'ok' && gradeNE.estado === 'carregando')) && <p className="nota">Carregando…</p>}
            {grade.estado === 'ausente' && (
              <SemDados arquivo="web/public/data/vento_grade.json" comando={'python -m etl.diagnostico\npython -m etl.run_all'} />
            )}
            {grade.estado === 'erro' && <p className="faixa" role="alert">{grade.mensagem}</p>}
            {erroCampo && <p className="faixa" role="alert">O arquivo de vento está num formato inesperado: {erroCampo}</p>}
            {gradeNE.estado === 'erro' && <p className="nota" role="status">Grade fina do Nordeste indisponível: {gradeNE.mensagem}</p>}

            {campo && (
              <>
                <Introducao
                  aberta={introAberta}
                  aoFechar={() => mudarIntro(false)} aoAbrir={() => mudarIntro(true)}
                  aoVerComoFunciona={() => setAba('como')}
                />
                <div className="controles" role="group" aria-label="Controles do mapa">
                  <fieldset className="camadas">
                    <legend className="so-leitor">Camada do mapa</legend>
                    {CAMADAS.map(([id, nome]) => (
                      <label key={id} className={camada === id ? 'camada ativa' : 'camada'}>
                        <input type="radio" name="camada" value={id} checked={camada === id} onChange={() => setCamada(id)} />
                        <span>{nome}</span>
                      </label>
                    ))}
                  </fieldset>
                  <button type="button" className="botao" onClick={() => setTocando((t) => !t)} aria-pressed={tocando}>
                    {tocando ? 'Pausar horas' : 'Passar as horas'}
                  </button>
                  <input
                    type="range" min="0" max={campo.nHoras - 1} step="0.05" value={tempo}
                    onChange={(e) => { setTocando(false); setTempo(Number(e.target.value)) }}
                    aria-label="Hora da previsão" aria-valuetext={horaLocal(campo.horas[hora])} className="deslizante"
                  />
                  <output className="hora">{horaLocal(campo.horas[hora])}</output>
                  <details className="opcoes">
                    <summary>Opções</summary>
                    <div className="opcoes-corpo">
                      <label className="opcao"><input type="checkbox" checked={animar} onChange={(e) => setAnimar(e.target.checked)} /> Vento em movimento</label>
                      <label className="opcao"><input type="checkbox" checked={mostrarPontos} onChange={(e) => setMostrarPontos(e.target.checked)} /> Pontos de referência</label>
                      <label className="opcao">
                        Velocidade das horas
                        <select aria-label="Velocidade das horas" value={velocidade} onChange={(e) => setVelocidade(Number(e.target.value))} className="seletor">
                          {VELOCIDADES.map(([v, nome]) => <option key={v} value={v}>{nome}</option>)}
                        </select>
                      </label>
                    </div>
                  </details>
                </div>

                <div className="grade-mapa">
                  <MapaVento
                    campo={campo} estados={estados} pontos={pontos} tempo={tempo}
                    camada={camada} mostrarPontos={mostrarPontos} animar={animar} tema={tema}
                  />
                  <aside className="lateral" aria-label="Ajuda e tabela">
                    <Guia camada={camada} alturaVento={campo.alturaVento} temNordeste={Boolean(campo.regional)} />
                    <TabelaEstados campo={campo} estados={estados} hora={hora} />
                  </aside>
                </div>

                <div className="bloco-enso">
                  {enso.estado === 'ok' && <Enso dados={enso.dados} tema={tema} />}
                  {enso.estado === 'ausente' && (
                    <SemDados arquivo="web/public/data/enso.json" comando="python -m etl.enso" />
                  )}
                  {enso.estado === 'erro' && <p className="faixa" role="alert">{enso.mensagem}</p>}
                </div>
              </>
            )}
          </>
        )}

        {aba === 'como' && <ComoFunciona />}
        {aba === 'acoes' && <PainelAcoes />}
        {aba === 'sobre' && (
          <Sobre
            grade={grade.estado === 'ok' ? grade.dados : null}
            enso={enso.estado === 'ok' ? enso.dados : null}
            nordeste={gradeNE.estado === 'ok' ? gradeNE.dados : null}
          />
        )}
      </main>

      <footer className="rodape">
        <p>{ATRIBUICAO}</p>
        <p>{AVISO_INVESTIMENTO}</p>
        {geradoEm && <p>Vento atualizado em {horaLocal(geradoEm)} (Brasília).</p>}
      </footer>
    </div>
  )
}
