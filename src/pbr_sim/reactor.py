"""Integracion numerica de EDOs acopladas y calculo de indicadores de desempeno."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
import pandas as pd
from scipy.integrate import solve_ivp

from .chemistry import (
    co2_equilibrium_conc,
    co2_gas_supply_rate_mol_L_h,
    co2_transfer_rate_mol_L_h,
    estimate_kla_from_vvm,
)
from .config import (
    MOLAR_MASS_C,
    MOLAR_MASS_CO2,
    OperatingConditions,
    ReactorGeometry,
    SpeciesParams,
)
from .energy import EnergyBreakdown, compute_energy_consumption
from .kinetics import specific_growth_rate


@dataclass(frozen=True)
class SimulationSummary:
    """Resumen de indicadores de desempeno y verificacion de balance de masa."""

    species_name: str
    pressure_atm: float
    kLa_h: float
    CT0_mol_L: float
    X0_g_L: float
    Xf_g_L: float
    CTf_mol_L: float
    productivity_g_L_day: float
    co2_eq_biomass_g_L: float
    co2_eq_biomass_total_g: float
    co2_atm_transferred_g_L: float
    co2_atm_fixed_g_L: float
    co2_fed_g_L: float
    co2_utilization_eff_pct: float
    total_energy_kWh: float
    specific_energy_kWh_per_g_co2: float
    mass_balance_error_mol_L: float


@dataclass(frozen=True)
class SimulationResult:
    """Resultado completo de una simulacion dinamica del fotobiorreactor."""

    species: SpeciesParams
    geometry: ReactorGeometry
    conditions: OperatingConditions
    energy: EnergyBreakdown
    summary: SimulationSummary
    timeseries: pd.DataFrame


def simulate_reactor(
    species: SpeciesParams,
    geometry: ReactorGeometry,
    conditions: OperatingConditions,
    n_points: int = 241,
    enforce_gas_supply_limit: bool = True,
) -> SimulationResult:
    """Resuelve el sistema de EDOs acopladas (X, CT, Matm) usando SciPy solve_ivp."""
    kLa_eff = (
        conditions.kLa_h
        if conditions.kLa_h is not None
        else estimate_kla_from_vvm(conditions.vvm)
    )
    CT0 = (
        conditions.CT0_override
        if conditions.CT0_override is not None
        else species.CT0_default
    )
    X0 = species.X0
    t_end_h = conditions.duration_h
    t_eval = np.linspace(0.0, t_end_h, n_points)

    def ode_rhs(_t: float, y: np.ndarray) -> list[float]:
        X = max(float(y[0]), 0.0)
        CT = max(float(y[1]), 0.0)

        mu, _ = specific_growth_rate(
            CT_mol_L=CT,
            irradiance_umol=conditions.irradiance_umol,
            temperature_C=conditions.temperature_C,
            pH=conditions.pH,
            species=species,
        )
        dX_dt = (mu - species.kd) * X
        r_C = (species.f_C / MOLAR_MASS_C) * max(dX_dt, 0.0)
        r_tr = co2_transfer_rate_mol_L_h(
            CT=CT,
            kLa_h=kLa_eff,
            pH=conditions.pH,
            temperature_C=conditions.temperature_C,
            co2_mole_fraction=conditions.co2_mole_fraction,
            vvm=conditions.vvm,
            pressure_atm=conditions.pressure_atm,
            enforce_gas_supply_limit=enforce_gas_supply_limit,
        )
        dCT_dt = r_tr - r_C
        dMatm_dt = r_tr
        return [dX_dt, dCT_dt, dMatm_dt]

    sol = solve_ivp(
        ode_rhs,
        t_span=(0.0, t_end_h),
        y0=[X0, CT0, 0.0],
        method="BDF",
        t_eval=t_eval,
        rtol=1e-7,
        atol=1e-10,
    )
    if not sol.success:
        raise RuntimeError(f"Fallo la integracion numerica: {sol.message}")

    t_h = sol.t
    X_arr = np.maximum(sol.y[0], 0.0)
    CT_arr = np.maximum(sol.y[1], 0.0)
    Matm_arr = sol.y[2]

    # Calcular tasas instantaneas a lo largo del tiempo para diagnostico y graficas
    mu_arr = np.zeros_like(t_h)
    rtr_arr = np.zeros_like(t_h)
    rC_arr = np.zeros_like(t_h)
    for i in range(len(t_h)):
        mu_i, _ = specific_growth_rate(
            CT_mol_L=float(CT_arr[i]),
            irradiance_umol=conditions.irradiance_umol,
            temperature_C=conditions.temperature_C,
            pH=conditions.pH,
            species=species,
        )
        mu_arr[i] = mu_i
        rC_arr[i] = (species.f_C / MOLAR_MASS_C) * max((mu_i - species.kd) * float(X_arr[i]), 0.0)
        rtr_arr[i] = co2_transfer_rate_mol_L_h(
            CT=float(CT_arr[i]),
            kLa_h=kLa_eff,
            pH=conditions.pH,
            temperature_C=conditions.temperature_C,
            co2_mole_fraction=conditions.co2_mole_fraction,
            vvm=conditions.vvm,
            pressure_atm=conditions.pressure_atm,
            enforce_gas_supply_limit=enforce_gas_supply_limit,
        )

    co2_eq_arr = (MOLAR_MASS_CO2 / MOLAR_MASS_C) * species.f_C * np.maximum(X_arr - X0, 0.0)
    df = pd.DataFrame(
        {
            "time_h": t_h,
            "time_days": t_h / 24.0,
            "biomass_g_L": X_arr,
            "CT_mol_L": CT_arr,
            "CT_mmol_L": CT_arr * 1000.0,
            "Matm_mol_L": Matm_arr,
            "mu_h": mu_arr,
            "r_tr_mol_L_h": rtr_arr,
            "r_C_mol_L_h": rC_arr,
            "co2_eq_biomass_g_L": co2_eq_arr,
        }
    )

    Xf = float(X_arr[-1])
    CTf = float(CT_arr[-1])
    Matm_f = float(Matm_arr[-1])

    delta_X = max(Xf - X0, 0.0)
    productivity = delta_X / conditions.duration_days
    delta_C_bio_mol_L = (species.f_C / MOLAR_MASS_C) * delta_X
    co2_eq_bio_g_L = delta_C_bio_mol_L * MOLAR_MASS_CO2
    co2_eq_bio_total_g = co2_eq_bio_g_L * geometry.working_volume_L

    # Carbono atmosferico efectivamente fijado en biomasa (excluye lo tomado del CT0 inicial)
    delta_C_from_inventory = max(CT0 - CTf, 0.0)
    delta_C_atm_fixed_mol_L = max(delta_C_bio_mol_L - delta_C_from_inventory, 0.0)
    co2_atm_fixed_g_L = delta_C_atm_fixed_mol_L * MOLAR_MASS_CO2
    co2_atm_transferred_g_L = Matm_f * MOLAR_MASS_CO2

    # CO2 alimentado en fase gaseosa durante todo el cultivo
    co2_supply_rate = co2_gas_supply_rate_mol_L_h(
        vvm=conditions.vvm,
        co2_mole_fraction=conditions.co2_mole_fraction,
        temperature_C=conditions.temperature_C,
        pressure_atm=conditions.pressure_atm,
    )
    co2_fed_mol_L = co2_supply_rate * t_end_h
    co2_fed_g_L = co2_fed_mol_L * MOLAR_MASS_CO2
    eta_co2_pct = (delta_C_atm_fixed_mol_L / co2_fed_mol_L * 100.0) if co2_fed_mol_L > 0 else 0.0

    energy = compute_energy_consumption(geometry=geometry, conditions=conditions)
    specific_energy = (
        energy.total_energy_kWh / co2_eq_bio_total_g if co2_eq_bio_total_g > 1e-9 else float("inf")
    )

    # Cierre de balance de carbono: (CTf - CT0) + delta_C_bio - Matm_f == 0 (cuando mu >= kd)
    mass_balance_error = abs((CTf - CT0) + delta_C_bio_mol_L - Matm_f)

    summary = SimulationSummary(
        species_name=species.name,
        pressure_atm=conditions.pressure_atm,
        kLa_h=kLa_eff,
        CT0_mol_L=CT0,
        X0_g_L=X0,
        Xf_g_L=Xf,
        CTf_mol_L=CTf,
        productivity_g_L_day=productivity,
        co2_eq_biomass_g_L=co2_eq_bio_g_L,
        co2_eq_biomass_total_g=co2_eq_bio_total_g,
        co2_atm_transferred_g_L=co2_atm_transferred_g_L,
        co2_atm_fixed_g_L=co2_atm_fixed_g_L,
        co2_fed_g_L=co2_fed_g_L,
        co2_utilization_eff_pct=eta_co2_pct,
        total_energy_kWh=energy.total_energy_kWh,
        specific_energy_kWh_per_g_co2=specific_energy,
        mass_balance_error_mol_L=mass_balance_error,
    )

    return SimulationResult(
        species=species,
        geometry=geometry,
        conditions=conditions,
        energy=energy,
        summary=summary,
        timeseries=df,
    )


def evaluate_fast_metrics(
    species: SpeciesParams,
    geometry: ReactorGeometry,
    conditions: OperatingConditions,
    enforce_gas_supply_limit: bool = True,
) -> tuple[float, float]:
    """Evaluador rapido (CO2_eq_biomass_g_L, total_energy_kWh) para Sobol y optimizacion.

    Precalcula constantes invariantes en el tiempo (fI, fT, fpH, alpha0, C*CO2, max_supply)
    e integra con LSODA sin construir DataFrames intermedios (~20x mas rapido).
    """
    from .chemistry import carbonate_fractions
    from .kinetics import light_factor, ph_factor, temperature_factor

    kLa_eff = (
        conditions.kLa_h
        if conditions.kLa_h is not None
        else estimate_kla_from_vvm(conditions.vvm)
    )
    CT0 = (
        conditions.CT0_override
        if conditions.CT0_override is not None
        else species.CT0_default
    )
    X0 = species.X0
    t_end_h = conditions.duration_h

    fI = light_factor(conditions.irradiance_umol, species.K_I)
    fT = temperature_factor(conditions.temperature_C, species.T_opt, species.sigma_T)
    fpH = ph_factor(conditions.pH, species.pH_opt, species.sigma_pH)
    mu_base = species.mu_max * fI * fT * fpH
    kd = species.kd
    K_C = species.K_C
    c_stoich = species.f_C / MOLAR_MASS_C

    alpha0, _, _ = carbonate_fractions(conditions.pH, conditions.temperature_C)
    c_star = co2_equilibrium_conc(
        conditions.co2_mole_fraction, conditions.temperature_C, conditions.pressure_atm
    )
    max_supply = co2_gas_supply_rate_mol_L_h(
        conditions.vvm,
        conditions.co2_mole_fraction,
        conditions.temperature_C,
        conditions.pressure_atm,
    )

    def rhs(_t: float, y: np.ndarray) -> list[float]:
        X = y[0] if y[0] > 0.0 else 0.0
        CT = y[1] if y[1] > 0.0 else 0.0
        mu = mu_base * (CT / (K_C + CT))
        dX = (mu - kd) * X
        r_C = c_stoich * dX if dX > 0.0 else 0.0
        r_tr = kLa_eff * (c_star - alpha0 * CT)
        if enforce_gas_supply_limit and r_tr > max_supply:
            r_tr = max_supply
        return [dX, r_tr - r_C]

    sol = solve_ivp(
        rhs,
        t_span=(0.0, t_end_h),
        y0=[X0, CT0],
        method="LSODA",
        rtol=1e-6,
        atol=1e-9,
    )
    Xf = max(float(sol.y[0, -1]), 0.0) if sol.success else X0
    co2_eq_g_L = (MOLAR_MASS_CO2 / MOLAR_MASS_C) * species.f_C * max(Xf - X0, 0.0)
    energy = compute_energy_consumption(geometry=geometry, conditions=conditions)
    return co2_eq_g_L, energy.total_energy_kWh
