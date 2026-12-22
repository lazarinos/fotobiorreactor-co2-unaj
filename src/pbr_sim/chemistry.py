"""Equilibrio quimico del carbono inorganico y transferencia de masa gas-liquido."""

from __future__ import annotations

import math

from .config import GAS_CONSTANT_L_ATM


def carbonate_pka(temperature_C: float) -> tuple[float, float]:
    """Calcula pKa1 y pKa2 del acido carbonico con correccion termica.

    Centrado en pKa1(25 C) = 6.35 y pKa2(25 C) = 10.33 (Seccion 8.6).
    """
    delta_T = temperature_C - 25.0
    pka1 = 6.35 - 0.0052 * delta_T
    pka2 = 10.33 - 0.0090 * delta_T
    return pka1, pka2


def carbonate_fractions(pH: float, temperature_C: float = 25.0) -> tuple[float, float, float]:
    """Devuelve fracciones molares (alpha0: CO2*, alpha1: HCO3-, alpha2: CO3^2-)."""
    pka1, pka2 = carbonate_pka(temperature_C)
    term1 = 10.0 ** (pH - pka1)
    term2 = 10.0 ** (2.0 * pH - pka1 - pka2)
    denom = 1.0 + term1 + term2
    alpha0 = 1.0 / denom
    alpha1 = term1 / denom
    alpha2 = term2 / denom
    return alpha0, alpha1, alpha2


def henry_co2_mol_per_L_atm(temperature_C: float) -> float:
    """Constante de Henry Hcp(T) para CO2 en agua [mol / (L * atm)].

    A 25 C devuelve 0.034 mol/(L*atm), con dependencia termica d(ln H)/d(1/T) = 2300 K
    (Burkholder et al., 2019; compilacion de Sander/NIST).
    """
    T_K = temperature_C + 273.15
    return 0.034 * math.exp(2300.0 * (1.0 / T_K - 1.0 / 298.15))


def co2_equilibrium_conc(
    co2_mole_fraction: float,
    temperature_C: float = 25.0,
    pressure_atm: float = 1.0,
) -> float:
    """Concentracion de equilibrio de CO2 molecular disuelto C*CO2 [mol/L]."""
    p_co2_atm = co2_mole_fraction * pressure_atm
    return henry_co2_mol_per_L_atm(temperature_C) * p_co2_atm


def estimate_kla_from_vvm(vvm: float) -> float:
    """Correlacion hidrodinamica de referencia kLa(vvm) [h^-1] para columna de burbujeo.

    Calibrada al rango del proyecto (18 a 72 h^-1 para vvm entre 0.10 y 0.50).
    """
    vvm_safe = max(vvm, 1e-4)
    return 120.0 * (vvm_safe ** 0.82)


def co2_gas_supply_rate_mol_L_h(
    vvm: float,
    co2_mole_fraction: float,
    temperature_C: float,
    pressure_atm: float = 1.0,
) -> float:
    """Caudal molar especifico de CO2 alimentado en fase gaseosa [mol / (L_liq * h)]."""
    T_K = temperature_C + 273.15
    vol_gas_per_L_liq_h = vvm * 60.0  # L_gas / (L_liq * h)
    molar_air_rate = (pressure_atm * vol_gas_per_L_liq_h) / (GAS_CONSTANT_L_ATM * T_K)
    return molar_air_rate * co2_mole_fraction


def co2_transfer_rate_mol_L_h(
    CT: float,
    kLa_h: float,
    pH: float,
    temperature_C: float,
    co2_mole_fraction: float,
    vvm: float,
    pressure_atm: float = 1.0,
    enforce_gas_supply_limit: bool = True,
) -> float:
    """Velocidad volumetrica de transferencia de CO2 r_tr [mol / (L * h)].

    Aplica r_tr = kLa * (C*CO2 - alpha0 * CT), acotada fisicamente por el
    suministro molar de CO2 presente en la corriente gaseosa de entrada.
    """
    alpha0, _, _ = carbonate_fractions(pH=pH, temperature_C=temperature_C)
    c_star = co2_equilibrium_conc(
        co2_mole_fraction=co2_mole_fraction,
        temperature_C=temperature_C,
        pressure_atm=pressure_atm,
    )
    r_tr_potential = kLa_h * (c_star - alpha0 * max(CT, 0.0))

    if enforce_gas_supply_limit and r_tr_potential > 0.0:
        max_supply = co2_gas_supply_rate_mol_L_h(
            vvm=vvm,
            co2_mole_fraction=co2_mole_fraction,
            temperature_C=temperature_C,
            pressure_atm=pressure_atm,
        )
        return min(r_tr_potential, max_supply)
    return r_tr_potential
