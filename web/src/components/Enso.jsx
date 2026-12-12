import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { TEMAS } from '../lib/cores.js'
import { comSinal, mesAno } from '../lib/formatar.js'

const LIMIAR = 0.5
const MAX_MESES = 60
const MIN_PX_POR_MES = 7 // abaixo disso as barras ficam finas demais; mostra menos meses
const ALTURA = 250
const M = { e: 36, d: 66, t: 14, b: 28 }

function categoria(a3) {
  if (a3 >= LIMIAR) return 'quente'
  if (a3 <= -LIMIAR) return 'frio'
  return 'neutro'
}

// Barra a partir do eixo zero, com 4 px de arredondamento só na ponta do dado.
function caminhoBarra(x, w, y0, y1) {
  const topo = Math.min(y0, y1)
  const h = Math.max(Math.abs(y1 - y0), 1)
  const r = Math.min(4, h / 2, w / 2)
  if (y1 <= y0) {
    return `M${x},${y0} L${x},${topo + r} Q${x},${topo} ${x + r},${topo} L${x + w - r},${topo} Q${x + w},${topo} ${x + w},${topo + r} L${x + w},${y0} Z`
  }
  const fundo = y0 + h
  return `M${x},${y0} L${x},${fundo - r} Q${x},${fundo} ${x + r},${fundo} L${x + w - r},${fundo} Q${x + w},${fundo} ${x + w},${fundo - r} L${x + w},${y0} Z`
}

function useLargura(ref, inicial = 600) {
  const [largura, setLargura] = useState(inicial)
  useEffect(() => {
    const el = ref.current
    const medir = () => setLargura(Math.max(260, Math.floor(el.clientWidth)))
    medir()
    const ro = new ResizeObserver(medir)
    ro.observe(el)
    return () => ro.disconnect()
  }, [ref])
  return largura
}

function Enso({ dados, tema }) {
  const c = TEMAS[tema]
  const caixaRef = useRef(null)
  const L = useLargura(caixaRef)
  const [ativo, setAtivo] = useState(null)

  const plotW = L - M.e - M.d
  const plotH = ALTURA - M.t - M.b
  const completa = useMemo(() => dados.serie.filter((p) => p.a3 !== null), [dados])
  const nMeses = Math.max(12, Math.min(MAX_MESES, Math.floor(plotW / MIN_PX_POR_MES)))
  const serie = completa.slice(-nMeses)

  const limite = Math.max(2, Math.ceil(Math.max(...serie.map((p) => Math.abs(p.a3)))))
  const y = (v) => M.t + ((limite - v) / (2 * limite)) * plotH
  const slot = plotW / serie.length
  const larguraBarra = Math.min(slot - 2, 24)
  const xBarra = (i) => M.e + i * slot + (slot - larguraBarra) / 2
  const corDe = (a3) => ({ quente: c.poloQuente, frio: c.poloFrio, neutro: c.neutro })[categoria(a3)]

  const ticksY = []
  for (let v = -limite; v <= limite; v++) ticksY.push(v)

  // Rótulos de ano: só nos meses de janeiro (e no 1º mês, se não colidir com a primeira janeiro).
  const indicesJaneiro = serie.flatMap((p, i) => (p.d.endsWith('-01') ? [i] : []))
  const rotulosAno = [...indicesJaneiro]
  if (indicesJaneiro.length === 0 || indicesJaneiro[0] >= 6) rotulosAno.unshift(0)

  const u = dados.ultimo
  const pAtivo = ativo === null ? null : serie[ativo]

  return (
    <section className="cartao" aria-labelledby="enso-titulo">
      <h2 id="enso-titulo" className="cartao-titulo">El Niño e La Niña</h2>

      <div className="enso-grid">
        <div className="enso-resumo">
          <div className="stat">
            <div className="stat-rotulo">Niño 3.4, média de 3 meses ({mesAno(u.data)})</div>
            <div className="stat-valor">
              {comSinal(u.anom_3m)} <span>°C</span>
            </div>
            <div className="stat-sub">
              <i className="ponto" style={{ background: corDe(u.anom_3m) }} aria-hidden="true" />
              {u.categoria}
            </div>
          </div>

          <ul className="chaves chaves-coluna" aria-label="Legenda do gráfico">
            <li><i className="chave" style={{ background: c.poloQuente }} />Mais quente que o normal (El Niño)</li>
            <li><i className="chave" style={{ background: c.neutro }} />Neutro (entre {comSinal(-LIMIAR)} e {comSinal(LIMIAR)})</li>
            <li><i className="chave" style={{ background: c.poloFrio }} />Mais frio que o normal (La Niña)</li>
          </ul>
          <p className="nota">{dados.aviso}</p>
        </div>

        <div>
          <p className="subtitulo">
            Anomalia da temperatura do mar, últimos {serie.length} meses (°C, média de 3 meses, base 1991–2020)
          </p>
          <div ref={caixaRef} className="grafico-caixa">
            <svg width={L} height={ALTURA} className="grafico" role="img"
              aria-label={`Barras da média de 3 meses da anomalia do Niño 3.4. Último valor: ${comSinal(u.anom_3m)} °C em ${mesAno(u.data)}, ${u.categoria}.`}>
              {ticksY.map((v) => (
                <g key={v}>
                  <line x1={M.e} x2={L - M.d} y1={y(v)} y2={y(v)} stroke={v === 0 ? c.eixo : c.grade} strokeWidth="1" />
                  <text x={M.e - 8} y={y(v)} textAnchor="end" dominantBaseline="middle" fontSize="11" fill={c.tintaSec}>
                    {comSinal(v, 0)}
                  </text>
                </g>
              ))}

              {serie.map((p, i) => (
                <path key={p.d} d={caminhoBarra(xBarra(i), larguraBarra, y(0), y(p.a3))}
                  fill={corDe(p.a3)} opacity={ativo === null || ativo === i ? 1 : 0.5} />
              ))}

              {[LIMIAR, -LIMIAR].map((v) => (
                <g key={v}>
                  <line x1={M.e} x2={L - M.d + 8} y1={y(v)} y2={y(v)} stroke={c.tintaSec} strokeWidth="1.5" strokeDasharray="6 4" />
                  <text x={L - M.d + 12} y={y(v)} fontSize="11" fill={c.tintaSec}>
                    <tspan x={L - M.d + 12} dy={v > 0 ? '-0.2em' : '0.9em'}>{v > 0 ? 'El Niño' : 'La Niña'}</tspan>
                    <tspan x={L - M.d + 12} dy="1.15em">{comSinal(v)} °C</tspan>
                  </text>
                </g>
              ))}

              {rotulosAno.map((i) => (
                <text key={`x${serie[i].d}`} x={xBarra(i) + larguraBarra / 2} y={ALTURA - 8} textAnchor="middle" fontSize="11" fill={c.tintaSec}>
                  {serie[i].d.slice(0, 4)}
                </text>
              ))}

              {serie.map((p, i) => (
                <rect key={`h${p.d}`} x={M.e + i * slot} y={M.t} width={slot} height={plotH} fill="transparent"
                  onPointerEnter={() => setAtivo(i)} onPointerMove={() => setAtivo(i)} onPointerLeave={() => setAtivo(null)} />
              ))}
            </svg>

            {pAtivo && (
              <div className="dica dica-grafico" style={{ left: Math.min(Math.max(M.e + (ativo + 0.5) * slot, 90), L - 90) }}>
                <div className="dica-titulo">{mesAno(pAtivo.d)}</div>
                <div className="dica-valor">{comSinal(pAtivo.a3)} °C <span>média de 3 meses</span></div>
                <div className="dica-linha">mês isolado: {comSinal(pAtivo.a)} °C</div>
              </div>
            )}
          </div>
        </div>
      </div>

      <details className="tabela-detalhe">
        <summary>Ver como tabela</summary>
        <div className="tabela-rolagem">
          <table>
            <thead>
              <tr><th>Mês</th><th className="num">Mensal (°C)</th><th className="num">Média 3 meses (°C)</th></tr>
            </thead>
            <tbody>
              {[...serie].reverse().map((p) => (
                <tr key={p.d}>
                  <td>{mesAno(p.d)}</td>
                  <td className="num">{comSinal(p.a, 2)}</td>
                  <td className="num">{comSinal(p.a3, 2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  )
}

export default memo(Enso)
