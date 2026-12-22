"""Analisis de sensibilidad global mediante indices de Sobol (SALib)."""

from __future__ import annotations

import numpy as np
import pandas as pd
from SALib.analyze import sobol as sobol_analyze
from SALib.sample import sobol as sobol_sample

from .config import (
    DEFAULT_CO2_PPM,
    PRESSURE_SEA_LEVEL_ATM,
    OperatingConditions,
    ReactorGeometry,
    SpeciesParams,
    get_default_geometry,
)
from .reactor import evaluate_fast_metrics


def run_sobol_sensitivity(
    species: SpeciesParams,
    geometry: ReactorGeometry | None = None,
    base_samples: int = 256,
    pressure_atm: float = PRESSURE_SEA_LEVEL_ATM,
    CT0_override: float | None = None,
    seed: int = 42,
    *,
    duration_days: float = 5.0,
    co2_ppm: float = DEFAULT_CO2_PPM,
) -> pd.DataFrame:
    """Calcula los indices de Sobol S1 (primer orden) y ST (efecto total).

    Variables evaluadas (Seccion 11.2):
    - Temperatura (T): [20, 35] °C
    - Intensidad luminica (I): [50, 250] umol/(m2*s)
    - pH: rango fisiologico de cada especie
    - Coeficiente de transferencia (kLa): [18, 72] h^-1
    - Velocidad de aireacion (vvm): [0.10, 0.50] vvm
    """
    geom = geometry or get_default_geometry()
    problem = {
        "num_vars": 5,
        "names": ["T (°C)", "I (umol/m2·s)", "pH", "kLa (h^-1)", "vvm"],
        "bounds": [
            [20.0, 35.0],
            [50.0, 250.0],
            [species.pH_bounds[0], species.pH_bounds[1]],
            [18.0, 72.0],
            [0.10, 0.50],
        ],
    }

    param_values = sobol_sample.sample(
        problem,
        N=base_samples,
        calc_second_order=False,
        seed=seed,
    )

    Y_co2 = np.zeros(len(param_values), dtype=float)
    for idx, row in enumerate(param_values):
        T_val, I_val, pH_val, kLa_val, vvm_val = row
        cond = OperatingConditions(
            temperature_C=float(T_val),
            irradiance_umol=float(I_val),
            pH=float(pH_val),
            vvm=float(vvm_val),
            kLa_h=float(kLa_val),
            pressure_atm=pressure_atm,
            CT0_override=CT0_override,
            duration_days=duration_days,
            co2_ppm=co2_ppm,
        )
        co2_eq_g_L, _ = evaluate_fast_metrics(species=species, geometry=geom, conditions=cond)
        Y_co2[idx] = co2_eq_g_L

    if np.ptp(Y_co2) == 0:
        # Sin varianza en la respuesta no se pueden estimar índices de Sobol.
        Si = {key: np.full(problem["num_vars"], np.nan) for key in ("S1", "ST", "S1_conf", "ST_conf")}
    else:
        Si = sobol_analyze.analyze(
            problem,
            Y_co2,
            calc_second_order=False,
            print_to_console=False,
            seed=seed,
        )

    df = pd.DataFrame(
        {
            "species": species.name,
            "variable": problem["names"],
            "S1": np.clip(Si["S1"], 0.0, 1.0),
            "S1_conf": Si["S1_conf"],
            "ST": np.clip(Si["ST"], 0.0, 1.0),
            "ST_conf": Si["ST_conf"],
        }
    ).sort_values("ST", ascending=False, ignore_index=True)
    return df
