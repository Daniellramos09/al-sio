import { memo, useMemo } from 'react'
import { amostrarHora, rotuloCardeal, velocidadeDirecao } from '../lib/campo.js'
import { msParaKmh, numero } from '../lib/formatar.js'

// Tabela por estado: é a "versão em tabela" do mapa (todo valor do mapa tem como ser lido sem passar o mouse).
// O valor de cada estado é a interpolação no CENTRO dele a partir da grade, não uma média do estado.
function TabelaEstados({ campo, estados, hora }) {
  const linhas = useMemo(() => {
    if (!estados) return []
    const saida = { u: 0, v: 0, chuva: 0 }
    return estados
      .map((e) => {
        if (!amostrarHora(campo, hora, e.centro[0], e.centro[1], saida)) return null
        const { vel, dir } = velocidadeDirecao(saida.u, saida.v)
        return { sigla: e.sigla, nome: e.nome, vel, dir, chuva: saida.chuva }
      })
      .filter(Boolean)
      .sort((a, b) => b.vel - a.vel)
  }, [campo, estados, hora])

  if (!estados) {
    return <p className="nota">A tabela por estado precisa do arquivo de contornos (estados.geojson). Rode <code>python -m etl.malha_estados</code>.</p>
  }

  return (
    <details className="tabela-detalhe">
      <summary>Ver como tabela, por estado</summary>
      <p className="nota">
        Valor interpolado no centro de cada estado, a partir de uma grade de poucos graus. É uma referência, não a média do estado.
      </p>
      <div className="tabela-rolagem tabela-alta">
        <table>
          <thead>
            <tr>
              <th>Estado</th>
              <th className="num">Vento (m/s)</th>
              <th className="num col-kmh">km/h</th>
              <th>Vindo de</th>
              <th className="num">Chuva (mm)</th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => (
              <tr key={l.sigla}>
                <td>{l.nome} <span className="sigla">{l.sigla}</span></td>
                <td className="num">{numero(l.vel)}</td>
                <td className="num col-kmh">{numero(msParaKmh(l.vel), 0)}</td>
                <td className="sem-quebra">{l.dir === null ? 'calmo' : `${rotuloCardeal(l.dir)} (${numero(l.dir, 0)}°)`}</td>
                <td className="num">{numero(l.chuva)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  )
}

export default memo(TabelaEstados)
