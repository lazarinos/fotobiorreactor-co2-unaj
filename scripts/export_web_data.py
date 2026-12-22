"""Exporta resultados verificados de Python (SciPy/SALib) para la Web App estatica."""

from __future__ import annotations

import json
from dataclasses import asdict
from pathlib import Path

import numpy as np

from pbr_sim.config import (
    DEFAULT_CO2_PPM,
    PRESSURE_JULIACA_ATM,
    PRESSURE_SEA_LEVEL_ATM,
    OperatingConditions,
    get_arthrospira_params,
    get_chlorella_params,
    get_default_conditions,
    get_default_geometry,
)
from pbr_sim.optimization import optimize_operation
from pbr_sim.reactor import evaluate_fast_metrics, simulate_reactor
from pbr_sim.sensitivity import run_sobol_sensitivity


def build_surface_grid(
    species, geometry, pressure_atm: float, co2_ppm: float, *,
    duration_days: float = 5.0, CT0_override: float | None = None,
    irradiance_umol: float = 180.0, vvm: float = 0.35,
) -> dict:
    T_vals = np.linspace(20.0, 35.0, 19)
    pH_vals = np.linspace(species.pH_bounds[0], species.pH_bounds[1], 19)
    Z = []
    for pH in pH_vals:
        row = []
        for T in T_vals:
            cond = OperatingConditions(
                temperature_C=float(T),
                irradiance_umol=irradiance_umol,
                pH=float(pH),
                vvm=vvm,
                kLa_h=None,
                co2_ppm=co2_ppm,
                pressure_atm=pressure_atm,
                duration_days=duration_days,
                CT0_override=CT0_override,
            )
            co2_eq, _ = evaluate_fast_metrics(species, geometry, cond)
            row.append(round(co2_eq, 5))
        Z.append(row)
    return {
        "T": [round(float(x), 3) for x in T_vals],
        "pH": [round(float(x), 3) for x in pH_vals],
        "Z": Z,
    }


def main() -> None:
    root = Path(__file__).resolve().parents[1]
    out_file = root / "web_demo" / "data" / "python_reference.js"
    out_file.parent.mkdir(parents=True, exist_ok=True)

    geom = get_default_geometry()
    chl = get_chlorella_params()
    art = get_arthrospira_params()

    # 1. Trayectorias de referencia Python (Juliaca 0.62 atm, 425 ppm) para validacion Python vs JS
    ref_cases = {}
    for key, sp, patm, ct0_ovr in [
        ("juliaca_chlorella", chl, PRESSURE_JULIACA_ATM, None),
        ("juliaca_arthrospira", art, PRESSURE_JULIACA_ATM, None),
        ("sealevel_chlorella", chl, PRESSURE_SEA_LEVEL_ATM, None),
        ("sealevel_arthrospira", art, PRESSURE_SEA_LEVEL_ATM, None),
        ("norm_juliaca_chlorella", chl, PRESSURE_JULIACA_ATM, 0.0010),
        ("norm_juliaca_arthrospira", art, PRESSURE_JULIACA_ATM, 0.0010),
    ]:
        cond = get_default_conditions(sp, pressure_atm=patm, CT0_override=ct0_ovr, co2_ppm=DEFAULT_CO2_PPM)
        res = simulate_reactor(sp, geom, cond, n_points=121)
        ts = res.timeseries
        ref_cases[key] = {
            "conditions": asdict(cond),
            "summary": asdict(res.summary),
            "t_days": [round(float(v), 5) for v in ts["time_days"]],
            "X": [round(float(v), 6) for v in ts["biomass_g_L"]],
            "CT": [round(float(v), 7) for v in ts["CT_mol_L"]],
            "Matm": [round(float(v), 7) for v in ts["Matm_mol_L"]],
            "mu": [round(float(v), 6) for v in ts["mu_h"]],
        }

    # 2. Sensibilidad global Sobol (Juliaca 0.62 atm, 425 ppm)
    sobol_c = run_sobol_sensitivity(chl, geometry=geom, base_samples=256, pressure_atm=PRESSURE_JULIACA_ATM)
    sobol_a = run_sobol_sensitivity(art, geometry=geom, base_samples=256, pressure_atm=PRESSURE_JULIACA_ATM)

    # 3. Optimizacion Differential Evolution (Juliaca 0.62 atm, 425 ppm)
    opt_list = []
    for sp in (chl, art):
        for wE in (0.0, 0.20):
            o = optimize_operation(sp, geometry=geom, pressure_atm=PRESSURE_JULIACA_ATM, energy_weight=wE)
            d = asdict(o)
            d.pop("simulation", None)
            opt_list.append(d)

    # 4. Superficies 3D (T x pH) para Plotly
    surfaces = {
        "chlorella": build_surface_grid(chl, geom, PRESSURE_JULIACA_ATM, DEFAULT_CO2_PPM),
        "arthrospira": build_surface_grid(art, geom, PRESSURE_JULIACA_ATM, DEFAULT_CO2_PPM),
    }

    payload = {
        "meta": {
            "co2_ppm_default": DEFAULT_CO2_PPM,
            "pressure_juliaca_atm": PRESSURE_JULIACA_ATM,
            "pressure_sealevel_atm": PRESSURE_SEA_LEVEL_ATM,
            "working_volume_L": round(geom.working_volume_L, 4),
            "geometric_volume_L": round(geom.geometric_volume_L, 4),
        },
        "reference_runs": ref_cases,
        "sobol": {
            "chlorella": sobol_c.to_dict(orient="records"),
            "arthrospira": sobol_a.to_dict(orient="records"),
        },
        "optimization": opt_list,
        "surfaces": surfaces,
    }

    js_text = (
        "// Generado automaticamente desde Python (SciPy solve_ivp + SALib + Differential Evolution)\n"
        f"window.PBR_PYTHON_DATA = {json.dumps(payload, ensure_ascii=False, separators=(',', ':'))};\n"
    )
    out_file.write_text(js_text, encoding="utf-8")
    print(f"EXPORT_WEB_DATA_OK -> {out_file} ({len(js_text):,} bytes)")


if __name__ == "__main__":
    main()
