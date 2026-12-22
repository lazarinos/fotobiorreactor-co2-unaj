"""Optimizacion bio-computacional mediante Differential Evolution (SciPy)."""

from __future__ import annotations

from dataclasses import dataclass

from scipy.optimize import differential_evolution

from .config import (
    DEFAULT_CO2_PPM,
    PRESSURE_SEA_LEVEL_ATM,
    OperatingConditions,
    ReactorGeometry,
    SpeciesParams,
    get_default_geometry,
)
from .reactor import SimulationResult, evaluate_fast_metrics, simulate_reactor


@dataclass(frozen=True)
class OptimizationOutcome:
    """Resultado de optimizacion monoobjetivo o multiobjetivo."""

    mode: str
    species_name: str
    energy_weight: float
    optimal_T_C: float
    optimal_I_umol: float
    optimal_pH: float
    optimal_vvm: float
    optimal_kLa_h: float
    co2_eq_biomass_g_L: float
    co2_atm_fixed_g_L: float
    productivity_g_L_day: float
    total_energy_kWh: float
    specific_energy_kWh_per_g_co2: float
    simulation: SimulationResult


def optimize_operation(
    species: SpeciesParams,
    geometry: ReactorGeometry | None = None,
    pressure_atm: float = PRESSURE_SEA_LEVEL_ATM,
    energy_weight: float = 0.0,
    CT0_override: float | None = None,
    couple_kla_to_vvm: bool = True,
    maxiter: int = 35,
    popsize: int = 10,
    seed: int = 42,
    *,
    duration_days: float = 5.0,
    co2_ppm: float = DEFAULT_CO2_PPM,
) -> OptimizationOutcome:
    """Optimiza condiciones de operacion (T, I, pH, vvm [, kLa]).

    - Si energy_weight == 0.0: maximiza CO2 equivalente en biomasa (Seccion 9.12).
    - Si energy_weight > 0.0: funcion multiobjetivo ponderada que balancea
      captura de CO2 (g/L) y penalizacion por energia consumida (kWh).
    - couple_kla_to_vvm=True evita soluciones fisicamente inviables acoplando
      kLa a la velocidad de aireacion (vvm).
    """
    geom = geometry or get_default_geometry()
    bounds = [
        (20.0, 35.0),
        (50.0, 250.0),
        species.pH_bounds,
        (0.10, 0.50),
    ]
    if not couple_kla_to_vvm:
        bounds.append((18.0, 72.0))

    def objective(x: list[float]) -> float:
        T_val, I_val, pH_val, vvm_val = float(x[0]), float(x[1]), float(x[2]), float(x[3])
        kLa_val = None if couple_kla_to_vvm else float(x[4])
        cond = OperatingConditions(
            temperature_C=T_val,
            irradiance_umol=I_val,
            pH=pH_val,
            vvm=vvm_val,
            kLa_h=kLa_val,
            pressure_atm=pressure_atm,
            CT0_override=CT0_override,
            duration_days=duration_days,
            co2_ppm=co2_ppm,
        )
        co2_score, total_e = evaluate_fast_metrics(species=species, geometry=geom, conditions=cond)
        energy_penalty = energy_weight * total_e
        return -(co2_score - energy_penalty)

    opt = differential_evolution(
        objective,
        bounds=bounds,
        maxiter=maxiter,
        popsize=popsize,
        tol=1e-4,
        seed=seed,
        polish=True,
    )

    best_x = opt.x
    best_cond = OperatingConditions(
        temperature_C=float(best_x[0]),
        irradiance_umol=float(best_x[1]),
        pH=float(best_x[2]),
        vvm=float(best_x[3]),
        kLa_h=None if couple_kla_to_vvm else float(best_x[4]),
        pressure_atm=pressure_atm,
        CT0_override=CT0_override,
        duration_days=duration_days,
        co2_ppm=co2_ppm,
    )
    best_sim = simulate_reactor(species=species, geometry=geom, conditions=best_cond, n_points=241)
    s = best_sim.summary

    mode = "Monoobjetivo (Max CO2)" if energy_weight == 0.0 else f"Multiobjetivo (wE={energy_weight:.2f})"
    return OptimizationOutcome(
        mode=mode,
        species_name=species.name,
        energy_weight=energy_weight,
        optimal_T_C=best_cond.temperature_C,
        optimal_I_umol=best_cond.irradiance_umol,
        optimal_pH=best_cond.pH,
        optimal_vvm=best_cond.vvm,
        optimal_kLa_h=s.kLa_h,
        co2_eq_biomass_g_L=s.co2_eq_biomass_g_L,
        co2_atm_fixed_g_L=s.co2_atm_fixed_g_L,
        productivity_g_L_day=s.productivity_g_L_day,
        total_energy_kWh=s.total_energy_kWh,
        specific_energy_kWh_per_g_co2=s.specific_energy_kWh_per_g_co2,
        simulation=best_sim,
    )
