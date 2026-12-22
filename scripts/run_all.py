"""Orquestador principal: ejecuta simulaciones, Sobol, optimizacion y genera entregables."""

from __future__ import annotations

import json
from dataclasses import asdict
from pathlib import Path

import pandas as pd

from pbr_sim.config import (
    PRESSURE_JULIACA_ATM,
    PRESSURE_SEA_LEVEL_ATM,
    get_arthrospira_params,
    get_chlorella_params,
    get_default_geometry,
)
from pbr_sim.optimization import optimize_operation
from pbr_sim.plotting import (
    plot_comparative_dynamics,
    plot_optimization_comparison,
    plot_sobol_indices,
)
from pbr_sim.scenarios import run_comparative_scenarios
from pbr_sim.sensitivity import run_sobol_sensitivity


def main() -> None:
    root = Path(__file__).resolve().parents[1]
    tables_dir = root / "outputs" / "tables"
    figures_dir = root / "outputs" / "figures"
    tables_dir.mkdir(parents=True, exist_ok=True)
    figures_dir.mkdir(parents=True, exist_ok=True)

    geom = get_default_geometry()
    chlorella = get_chlorella_params()
    arthrospira = get_arthrospira_params()

    print("[1/4] Ejecutando escenarios comparativos (Base, Normalizado, Juliaca)...")
    scenario_results, scenarios_df = run_comparative_scenarios(geometry=geom)
    scenarios_df.to_csv(tables_dir / "escenarios_comparativos.csv", index=False)

    print("[2/4] Ejecutando analisis de sensibilidad global de Sobol (SALib)...")
    sobol_c = run_sobol_sensitivity(chlorella, geometry=geom, base_samples=256, pressure_atm=PRESSURE_SEA_LEVEL_ATM)
    sobol_a = run_sobol_sensitivity(arthrospira, geometry=geom, base_samples=256, pressure_atm=PRESSURE_SEA_LEVEL_ATM)
    sobol_all = pd.concat([sobol_c, sobol_a], ignore_index=True)
    sobol_all.to_csv(tables_dir / "sensibilidad_sobol.csv", index=False)

    print("[3/4] Ejecutando optimizacion bio-computacional (Differential Evolution)...")
    opt_outcomes = [
        optimize_operation(chlorella, geometry=geom, pressure_atm=PRESSURE_SEA_LEVEL_ATM, energy_weight=0.0),
        optimize_operation(chlorella, geometry=geom, pressure_atm=PRESSURE_SEA_LEVEL_ATM, energy_weight=0.25),
        optimize_operation(arthrospira, geometry=geom, pressure_atm=PRESSURE_SEA_LEVEL_ATM, energy_weight=0.0),
        optimize_operation(arthrospira, geometry=geom, pressure_atm=PRESSURE_SEA_LEVEL_ATM, energy_weight=0.25),
    ]
    opt_rows = []
    for o in opt_outcomes:
        d = asdict(o)
        d.pop("simulation", None)
        opt_rows.append(d)
    opt_df = pd.DataFrame(opt_rows)
    opt_df.to_csv(tables_dir / "optimizacion_resultados.csv", index=False)

    # Exportar libro Excel unificado con todas las tablas
    excel_path = tables_dir / "resultados_fotobiorreactor.xlsx"
    with pd.ExcelWriter(excel_path, engine="openpyxl") as writer:
        scenarios_df.to_excel(writer, sheet_name="Escenarios", index=False)
        sobol_all.to_excel(writer, sheet_name="Sensibilidad_Sobol", index=False)
        opt_df.to_excel(writer, sheet_name="Optimizacion", index=False)

    print("[4/4] Generando graficos cientificos (300 DPI)...")
    fig1 = plot_comparative_dynamics(scenario_results, figures_dir / "fig1_dinamica_comparativa.png")
    fig2 = plot_sobol_indices(sobol_c, sobol_a, figures_dir / "fig2_sensibilidad_sobol.png")
    fig3 = plot_optimization_comparison(opt_outcomes, figures_dir / "fig3_optimizacion_comparativa.png")

    # Guardar resumen JSON de verificacion rapida
    summary_payload = {
        "geometry": {
            "diameter_m": geom.diameter_m,
            "height_m": geom.height_m,
            "geometric_volume_L": round(geom.geometric_volume_L, 4),
            "working_volume_L": round(geom.working_volume_L, 4),
        },
        "max_mass_balance_error_mol_L": float(scenarios_df["mass_balance_error_mol_L"].max()),
        "figures": [str(fig1.name), str(fig2.name), str(fig3.name)],
        "excel": str(excel_path.name),
    }
    (tables_dir / "resumen_ejecucion.json").write_text(
        json.dumps(summary_payload, indent=2, ensure_ascii=False), encoding="utf-8"
    )

    print("\n=== RESUMEN DE ESCENARIOS ===")
    cols = [
        "scenario",
        "species_name",
        "Xf_g_L",
        "productivity_g_L_day",
        "co2_eq_biomass_g_L",
        "co2_atm_fixed_g_L",
        "co2_utilization_eff_pct",
        "specific_energy_kWh_per_g_co2",
        "mass_balance_error_mol_L",
    ]
    print(scenarios_df[cols].to_string(index=False))
    print("\n=== TOP SENSIBILIDAD SOBOL (ST) ===")
    print(sobol_all[["species", "variable", "S1", "ST"]].to_string(index=False))
    print("\n=== OPTIMIZACION (DIFFERENTIAL EVOLUTION) ===")
    print(
        opt_df[
            [
                "species_name",
                "mode",
                "optimal_T_C",
                "optimal_I_umol",
                "optimal_pH",
                "optimal_vvm",
                "co2_eq_biomass_g_L",
                "specific_energy_kWh_per_g_co2",
            ]
        ].to_string(index=False)
    )
    print(f"\nListo. Tablas en: {tables_dir}\nGraficos en: {figures_dir}")


if __name__ == "__main__":
    main()
