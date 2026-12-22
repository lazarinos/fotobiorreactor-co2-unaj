"""Parametros geometricos, fisiologicos y operacionales del fotobiorreactor."""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Optional

PRESSURE_SEA_LEVEL_ATM: float = 1.00
PRESSURE_JULIACA_ATM: float = 0.62  # 3,826 m s. n. m. (estacion SPJL, Juliaca, Peru)
DEFAULT_CO2_PPM: float = 425.0  # Media global NOAA 2025 (425.62 +/- 0.05 ppm)
MOLAR_MASS_C: float = 12.011  # g/mol
MOLAR_MASS_CO2: float = 44.010  # g/mol
GAS_CONSTANT_L_ATM: float = 0.082057  # L*atm/(mol*K)


@dataclass(frozen=True)
class ReactorGeometry:
    """Geometria de la columna de burbujeo cilindrica vertical."""

    diameter_m: float = 0.10
    height_m: float = 1.00
    working_fraction: float = 0.80

    @property
    def cross_section_m2(self) -> float:
        return math.pi * (self.diameter_m ** 2) / 4.0

    @property
    def geometric_volume_m3(self) -> float:
        return self.cross_section_m2 * self.height_m

    @property
    def geometric_volume_L(self) -> float:
        return self.geometric_volume_m3 * 1000.0

    @property
    def working_volume_L(self) -> float:
        return self.geometric_volume_L * self.working_fraction

    @property
    def liquid_height_m(self) -> float:
        return self.height_m * self.working_fraction

    @property
    def illuminated_area_m2(self) -> float:
        """Area lateral cilindrica expuesta a iluminacion (m2)."""
        return math.pi * self.diameter_m * self.liquid_height_m


@dataclass(frozen=True)
class SpeciesParams:
    """Parametros cineticos y fisiologicos de cada microorganismo."""

    key: str
    name: str
    mu_max: float  # h^-1
    kd: float  # h^-1
    K_I: float  # umol fotones / (m2 * s)
    K_C: float  # mol/L
    T_opt: float  # °C
    sigma_T: float  # °C (ancho termico gaussiano)
    pH_opt: float  # adimensional
    sigma_pH: float  # adimensional (ancho de pH gaussiano)
    f_C: float  # fraccion masica de carbono en biomasa seca (g C / g biomasa)
    X0: float  # biomasa inicial (g/L)
    CT0_default: float  # carbono inorganico inicial adaptado al medio (mol/L)
    pH_bounds: tuple[float, float]


@dataclass(frozen=True)
class OperatingConditions:
    """Condiciones operacionales para una corrida de simulacion."""

    temperature_C: float
    irradiance_umol: float  # umol fotones / (m2 * s)
    pH: float
    vvm: float  # L_aire / (L_liquido * min)
    kLa_h: Optional[float] = None  # h^-1 (si es None, se calcula desde vvm)
    co2_ppm: float = DEFAULT_CO2_PPM
    pressure_atm: float = PRESSURE_JULIACA_ATM
    duration_days: float = 5.0
    CT0_override: Optional[float] = None  # permite forzar escenario normalizado

    @property
    def duration_h(self) -> float:
        return self.duration_days * 24.0

    @property
    def co2_mole_fraction(self) -> float:
        return self.co2_ppm * 1e-6


def get_default_geometry() -> ReactorGeometry:
    return ReactorGeometry(diameter_m=0.10, height_m=1.00, working_fraction=0.80)


def get_chlorella_params() -> SpeciesParams:
    return SpeciesParams(
        key="chlorella",
        name="Chlorella vulgaris",
        mu_max=0.035,
        kd=0.001,
        K_I=120.0,
        K_C=0.00020,
        T_opt=26.0,
        sigma_T=3.3,  # Pavlov (2025), R^2 = 0.92
        pH_opt=7.5,
        sigma_pH=1.2,
        f_C=0.50,
        X0=0.10,
        CT0_default=0.00020,
        pH_bounds=(6.5, 8.5),
    )


def get_arthrospira_params() -> SpeciesParams:
    return SpeciesParams(
        key="arthrospira",
        name="Arthrospira platensis",
        mu_max=0.025,
        kd=0.001,
        K_I=100.0,
        K_C=0.00100,
        T_opt=30.0,
        sigma_T=7.0,
        pH_opt=9.5,
        sigma_pH=1.0,
        f_C=0.50,
        X0=0.10,
        CT0_default=0.00200,
        pH_bounds=(8.5, 10.5),
    )


def get_default_conditions(
    species: SpeciesParams,
    pressure_atm: float = PRESSURE_JULIACA_ATM,
    CT0_override: Optional[float] = None,
    co2_ppm: float = DEFAULT_CO2_PPM,
) -> OperatingConditions:
    return OperatingConditions(
        temperature_C=species.T_opt,
        irradiance_umol=120.0,
        pH=species.pH_opt,
        vvm=0.20,
        kLa_h=None,
        co2_ppm=co2_ppm,
        pressure_atm=pressure_atm,
        duration_days=5.0,
        CT0_override=CT0_override,
    )
