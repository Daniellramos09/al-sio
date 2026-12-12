import { ATRIBUICAO, AVISO_INVESTIMENTO } from '../config.js'
import { horaLocal } from '../lib/formatar.js'

export default function Sobre({ grade, enso, nordeste }) {
  return (
    <div className="coluna">
      <section className="cartao">
        <h2 className="cartao-titulo">De onde vêm os dados</h2>
        <ul className="lista">
          <li>
            <strong>Vento e chuva:</strong>{' '}
            <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a>, previsão de modelos
            meteorológicos, em grade de {grade ? `${grade.grade.passo}°` : 'poucos graus'} sobre o Brasil.
            {grade && <> Vento a {grade.altura_vento_m} m de altura, atualizado em {horaLocal(grade.gerado_em)} (Brasília).</>}
            {nordeste && <> Sobre o Nordeste há uma grade mais fina, de {nordeste.grade.passo}° ({nordeste.grade.n_lat * nordeste.grade.n_lon} pontos), marcada com linha tracejada no mapa.</>}
          </li>
          <li>
            <strong>El Niño / La Niña:</strong> índice Niño 3.4 do{' '}
            <a href="https://www.cpc.ncep.noaa.gov/" target="_blank" rel="noreferrer">NOAA CPC</a>.
            {enso && <> Fonte: {enso.fonte}.</>}
          </li>
          <li>
            <strong>Contornos dos estados:</strong>{' '}
            <a href="https://www.ibge.gov.br/" target="_blank" rel="noreferrer">IBGE</a>, malha simplificada.
          </li>
        </ul>
        <p className="nota">{ATRIBUICAO}</p>
      </section>

      <section className="cartao">
        <h3 className="cartao-subtitulo">Limites dos dados</h3>
        <ul className="lista">
          <li>O horário mostrado é o de Brasília. A previsão cobre as próximas 48 horas a partir da hora em que o ETL rodou.</li>
          <li>Os valores de cada estado são os do ponto central dele, tirados de uma grade de poucos graus. Não são a média do estado.</li>
          <li>Os pontos de referência (polos eólicos, capitais, hidrelétricas) estão em posições <strong>aproximadas</strong>, e o vento mostrado neles vem da grade, não de uma medição.</li>
          <li>Quer entender o caminho dos dados e cada parte da tela? Veja a aba “Como funciona”.</li>
        </ul>
      </section>

      <section className="cartao">
        <h3 className="cartao-subtitulo">O que este projeto não é</h3>
        <ul className="lista">
          <li>Não é uma previsão para operar usinas: o vento de modelo em grade não substitui medição local, e o Open-Meteo alerta contra usar a velocidade absoluta para prever geração.</li>
          <li>O índice do El Niño exibido é uma aproximação para visualização. O oficial (ONI/RONI) usa outra base e regras próprias.</li>
          <li>O mapa e o site são de uso educacional e não comercial, como pedem os termos das fontes.</li>
          <li>{AVISO_INVESTIMENTO}</li>
        </ul>
      </section>
    </div>
  )
}
