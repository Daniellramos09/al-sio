"""Configuração central do ETL.

Tudo o que muda de um ambiente para outro (pastas, URLs, altura do vento,
lista de pontos) fica aqui, para os outros módulos não terem "números mágicos".

ATENÇÃO sobre o que NÃO foi conferido contra as fontes reais:
  * URLs e nomes de parâmetros foram escritos a partir da documentação pública,
    mas nenhuma chamada real foi feita durante a escrita deste código.
    Rode `python -m etl.diagnostico` antes de tudo: ele testa cada fonte
    com uma chamada pequena e diz o que falhou.
  * As coordenadas dos pontos abaixo são APROXIMADAS (centro da cidade ou da
    região). Não são as coordenadas oficiais de usinas ou parques.
"""
from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

# ---------------------------------------------------------------- pastas
RAIZ = Path(__file__).resolve().parent.parent
DATA_RAW = RAIZ / "data" / "raw"
DATA_CLEAN = RAIZ / "data" / "clean"
WEB_DATA = RAIZ / "web" / "public" / "data"

# Brasil não usa horário de verão desde 2019, então America/Sao_Paulo = UTC-3.
# Em Windows o pacote `tzdata` (requirements.txt) é necessário para este fuso.
FUSO_LOCAL = "America/Sao_Paulo"

# ---------------------------------------------------------------- fontes
URL_PREVISAO = "https://api.open-meteo.com/v1/forecast"
URL_HISTORICO = "https://archive-api.open-meteo.com/v1/archive"
URL_NOAA_NINO = "https://www.cpc.ncep.noaa.gov/data/indices/ersst5.nino.mth.91-20.ascii"
URL_IBGE_MALHA = "https://servicodados.ibge.gov.br/api/v3/malhas/paises/BR"
PARAMS_IBGE_MALHA = {
    "formato": "application/vnd.geo+json",
    "qualidade": "minima",
    "intrarregiao": "UF",
}

FONTE_PREVISAO = "open-meteo-previsao"
FONTE_HISTORICO = "open-meteo-historico"

ATRIBUICAO_OPEN_METEO = (
    "Dados meteorológicos: Open-Meteo.com (CC BY 4.0), uso não comercial."
)

# ---------------------------------------------------------------- vento
# Alturas de vento disponíveis na API de previsão: 10, 80, 120 e 180 m.
# 120 m é próxima da altura do cubo de turbinas modernas.
# (A API de histórico usa outra altura, ver ALTURA_VENTO_HISTORICO_M.)
ALTURAS_PREVISAO_VALIDAS = (10, 80, 120, 180)
ALTURA_VENTO_M = int(os.getenv("CLIMA_ALTURA_VENTO", "120"))
if ALTURA_VENTO_M not in ALTURAS_PREVISAO_VALIDAS:
    raise ValueError(
        f"CLIMA_ALTURA_VENTO={ALTURA_VENTO_M} inválida. Use uma de {ALTURAS_PREVISAO_VALIDAS}."
    )

# Reanálise (ERA5) costuma trazer vento a 100 m, não a 120 m. NÃO CONFERIDO.
ALTURA_VENTO_HISTORICO_M = 100

# O Open-Meteo avisa na documentação que a velocidade absoluta do vento
# não deve ser usada sozinha para prever geração de energia. Aqui o vento
# serve para visualização e estudo, não para estimar MWh.


# ---------------------------------------------------------------- grade
@dataclass(frozen=True)
class Grade:
    """Grade regular lat/lon que cobre o Brasil.

    Ordem dos pontos: linha a linha, do NORTE para o SUL e de OESTE para LESTE
    (linha-maior). O front-end depende dessa ordem.
    """

    lat_max: float = 6.0
    lat_min: float = -34.0
    lon_min: float = -74.0
    lon_max: float = -34.0
    passo: float = 2.0

    @property
    def n_lat(self) -> int:
        return int(round((self.lat_max - self.lat_min) / self.passo)) + 1

    @property
    def n_lon(self) -> int:
        return int(round((self.lon_max - self.lon_min) / self.passo)) + 1

    @property
    def lats(self) -> list[float]:
        return [round(self.lat_max - i * self.passo, 4) for i in range(self.n_lat)]

    @property
    def lons(self) -> list[float]:
        return [round(self.lon_min + j * self.passo, 4) for j in range(self.n_lon)]

    def pontos(self) -> list[tuple[float, float]]:
        return [(lat, lon) for lat in self.lats for lon in self.lons]

    def como_dict(self) -> dict:
        return {
            "lat_max": self.lat_max,
            "lat_min": self.lat_min,
            "lon_min": self.lon_min,
            "lon_max": self.lon_max,
            "passo": self.passo,
            "n_lat": self.n_lat,
            "n_lon": self.n_lon,
        }


GRADE = Grade(passo=float(os.getenv("CLIMA_PASSO_GRADE", "2.0")))

# Grade mais fina só sobre o Nordeste, onde se concentra a maior parte da geração
# eólica do país. Os limites são múltiplos de 0,5° e de 1°, então o passo pode ser
# trocado (CLIMA_PASSO_NORDESTE=1.0, por exemplo) sem a grade passar da borda.
# 0,5° dá 35 x 31 = 1085 pontos. ATENÇÃO: isso soma ~1100 pontos a cada rodada, e o
# limite do Open-Meteo por pontos/chamadas NÃO foi conferido (ver README).
GRADE_NORDESTE = Grade(
    lat_max=-1.0, lat_min=-18.0, lon_min=-49.0, lon_max=-34.0,
    passo=float(os.getenv("CLIMA_PASSO_NORDESTE", "0.5")),
)
HORAS_JANELA = int(os.getenv("CLIMA_HORAS_JANELA", "48"))
PONTOS_POR_CHAMADA = 100


# ---------------------------------------------------------------- pontos
@dataclass(frozen=True)
class Ponto:
    id: str
    nome: str
    uf: str
    submercado: str  # NE, N, S ou SE/CO (mapeamento simplificado por estado)
    lat: float
    lon: float
    tipo: str  # capital | polo_eolico | hidreletrica


# O submercado foi atribuído pelo estado, de forma simplificada. Conferir com
# a classificação oficial do ONS/CCEE antes de usar em qualquer análise séria.
PONTOS: tuple[Ponto, ...] = (
    # Nordeste
    Ponto("fortaleza", "Fortaleza", "CE", "NE", -3.73, -38.52, "capital"),
    Ponto("aracati", "Aracati", "CE", "NE", -4.56, -37.77, "polo_eolico"),
    Ponto("macau", "Macau", "RN", "NE", -5.11, -36.63, "polo_eolico"),
    Ponto("joao_camara", "João Câmara", "RN", "NE", -5.54, -35.82, "polo_eolico"),
    Ponto("teresina", "Teresina", "PI", "NE", -5.09, -42.80, "capital"),
    Ponto("recife", "Recife", "PE", "NE", -8.05, -34.88, "capital"),
    Ponto("petrolina", "Petrolina", "PE", "NE", -9.39, -40.50, "capital"),
    Ponto("sento_se", "Sento Sé", "BA", "NE", -9.74, -41.88, "polo_eolico"),
    Ponto("caetite", "Caetité", "BA", "NE", -14.07, -42.49, "polo_eolico"),
    Ponto("salvador", "Salvador", "BA", "NE", -12.97, -38.51, "capital"),
    # Norte
    Ponto("sao_luis", "São Luís", "MA", "N", -2.53, -44.30, "capital"),
    Ponto("belem", "Belém", "PA", "N", -1.46, -48.50, "capital"),
    Ponto("manaus", "Manaus", "AM", "N", -3.12, -60.02, "capital"),
    Ponto("tucurui", "Tucuruí", "PA", "N", -3.77, -49.67, "hidreletrica"),
    Ponto("altamira", "Altamira (região de Belo Monte)", "PA", "N", -3.20, -52.21, "hidreletrica"),
    Ponto("palmas", "Palmas", "TO", "N", -10.18, -48.33, "capital"),
    # Sudeste / Centro-Oeste
    Ponto("sao_paulo", "São Paulo", "SP", "SE/CO", -23.55, -46.63, "capital"),
    Ponto("rio_de_janeiro", "Rio de Janeiro", "RJ", "SE/CO", -22.91, -43.17, "capital"),
    Ponto("belo_horizonte", "Belo Horizonte", "MG", "SE/CO", -19.92, -43.94, "capital"),
    Ponto("vitoria", "Vitória", "ES", "SE/CO", -20.32, -40.34, "capital"),
    Ponto("brasilia", "Brasília", "DF", "SE/CO", -15.79, -47.88, "capital"),
    Ponto("goiania", "Goiânia", "GO", "SE/CO", -16.68, -49.25, "capital"),
    Ponto("cuiaba", "Cuiabá", "MT", "SE/CO", -15.60, -56.10, "capital"),
    Ponto("campo_grande", "Campo Grande", "MS", "SE/CO", -20.47, -54.62, "capital"),
    Ponto("porto_velho", "Porto Velho", "RO", "SE/CO", -8.76, -63.90, "capital"),
    Ponto("furnas", "Região do reservatório de Furnas", "MG", "SE/CO", -20.67, -46.31, "hidreletrica"),
    Ponto("ilha_solteira", "Ilha Solteira", "SP", "SE/CO", -20.43, -51.34, "hidreletrica"),
    # Sul
    Ponto("curitiba", "Curitiba", "PR", "S", -25.43, -49.27, "capital"),
    Ponto("florianopolis", "Florianópolis", "SC", "S", -27.60, -48.55, "capital"),
    Ponto("porto_alegre", "Porto Alegre", "RS", "S", -30.03, -51.23, "capital"),
    Ponto("osorio", "Osório", "RS", "S", -29.89, -50.27, "polo_eolico"),
    Ponto("santa_vitoria_do_palmar", "Santa Vitória do Palmar", "RS", "S", -33.52, -53.36, "polo_eolico"),
)

# Código IBGE da UF -> (sigla, nome). Usado para rotular a malha dos estados.
UF_IBGE = {
    11: ("RO", "Rondônia"), 12: ("AC", "Acre"), 13: ("AM", "Amazonas"),
    14: ("RR", "Roraima"), 15: ("PA", "Pará"), 16: ("AP", "Amapá"),
    17: ("TO", "Tocantins"), 21: ("MA", "Maranhão"), 22: ("PI", "Piauí"),
    23: ("CE", "Ceará"), 24: ("RN", "Rio Grande do Norte"), 25: ("PB", "Paraíba"),
    26: ("PE", "Pernambuco"), 27: ("AL", "Alagoas"), 28: ("SE", "Sergipe"),
    29: ("BA", "Bahia"), 31: ("MG", "Minas Gerais"), 32: ("ES", "Espírito Santo"),
    33: ("RJ", "Rio de Janeiro"), 35: ("SP", "São Paulo"), 41: ("PR", "Paraná"),
    42: ("SC", "Santa Catarina"), 43: ("RS", "Rio Grande do Sul"),
    50: ("MS", "Mato Grosso do Sul"), 51: ("MT", "Mato Grosso"),
    52: ("GO", "Goiás"), 53: ("DF", "Distrito Federal"),
}


def garantir_pastas() -> None:
    for pasta in (DATA_RAW, DATA_CLEAN, WEB_DATA):
        pasta.mkdir(parents=True, exist_ok=True)
