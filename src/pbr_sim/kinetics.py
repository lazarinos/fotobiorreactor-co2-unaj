"""Modelos cineticos multiplicativos de crecimiento microbiano."""

from __future__ import annotations

import math

from .config import SpeciesParams


def light_factor(irradiance_umol: float, K_I: float) -> float:
    """Limitacion por luz tipo Monod: fI = I / (KI + I)."""
    I_pos = max(irradiance_umol, 0.0)
    return I_pos / (K_I + I_pos)


def carbon_factor(CT_mol_L: float, K_C: float) -> float:
    """Limitacion por carbono inorganico total: fC = CT / (KC + CT)."""
    CT_pos = max(CT_mol_L, 0.0)
    return CT_pos / (K_C + CT_pos)


def temperature_factor(temperature_C: float, T_opt: float, sigma_T: float) -> float:
    """Respuesta termica gaussiana: fT = exp(-((T - Topt)/sigmaT)^2)."""
    return math.exp(-(((temperature_C - T_opt) / sigma_T) ** 2))


def ph_factor(pH: float, pH_opt: float, sigma_pH: float) -> float:
    """Respuesta al pH gaussiana: fpH = exp(-((pH - pHopt)/sigma_pH)^2)."""
    return math.exp(-(((pH - pH_opt) / sigma_pH) ** 2))


def specific_growth_rate(
    CT_mol_L: float,
    irradiance_umol: float,
    temperature_C: float,
    pH: float,
    species: SpeciesParams,
) -> tuple[float, dict[str, float]]:
    """Calcula la velocidad especifica de crecimiento mu [h^-1] y sus factores."""
    fI = light_factor(irradiance_umol, species.K_I)
    fC = carbon_factor(CT_mol_L, species.K_C)
    fT = temperature_factor(temperature_C, species.T_opt, species.sigma_T)
    fpH = ph_factor(pH, species.pH_opt, species.sigma_pH)
    mu = species.mu_max * fI * fC * fT * fpH
    return mu, {"fI": fI, "fC": fC, "fT": fT, "fpH": fpH}
