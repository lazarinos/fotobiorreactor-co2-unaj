"""Escenarios comparativos: base adaptado, normalizado y Nivel del Mar vs Juliaca."""

from __future__ import annotations

from dataclasses import asdict

import pandas as pd

from .config import (
    PRESSURE_JULIACA_ATM,
    PRESSURE_SEA_LEVEL_ATM,
    ReactorGeometry,
    get_arthrospira_params,
    get_chlorella_params,
    get_default_conditions,
    get_default_geometry,
)
from .reactor import SimulationResult, simulate_reactor


def run_comparative_scenarios(
    geometry: ReactorGeometry | None = None,
    normalized_CT0_mol_L: float = 0.00100,
) -> tuple[dict[str, SimulationResult], pd.DataFrame]:
    """Ejecuta los 6 escenarios clave del estudio y devuelve resultados + tabla resumen.

    Escenarios:
    1. Base adaptado (1.00 atm, CT0 especifico de cada medio)
    2. Normalizado (1.00 atm, mismo inventario inicial CT0 para ambas especies)
    3. Altitud Juliaca (0.62 atm, CT0 adaptado)
    """
    geom = geometry or get_default_geometry()
    chlorella = get_chlorella_params()
    arthrospira = get_arthrospira_params()

    specs = [
        ("base_1atm_chlorella", "Base adaptado (1.00 atm)", chlorella, PRESSURE_SEA_LEVEL_ATM, None),
        ("base_1atm_arthrospira", "Base adaptado (1.00 atm)", arthrospira, PRESSURE_SEA_LEVEL_ATM, None),
        (
            "norm_1atm_chlorella",
            f"Normalizado (1.00 atm, CT0={normalized_CT0_mol_L:.4f})",
            chlorella,
            PRESSURE_SEA_LEVEL_ATM,
            normalized_CT0_mol_L,
        ),
        (
            "norm_1atm_arthrospira",
            f"Normalizado (1.00 atm, CT0={normalized_CT0_mol_L:.4f})",
            arthrospira,
            PRESSURE_SEA_LEVEL_ATM,
            normalized_CT0_mol_L,
        ),
        ("juliaca_064atm_chlorella", "Juliaca (0.62 atm, adaptado)", chlorella, PRESSURE_JULIACA_ATM, None),
        ("juliaca_064atm_arthrospira", "Juliaca (0.62 atm, adaptado)", arthrospira, PRESSURE_JULIACA_ATM, None),
    ]

    results: dict[str, SimulationResult] = {}
    rows: list[dict] = []
    for key, label, sp, patm, ct0_ovr in specs:
        cond = get_default_conditions(sp, pressure_atm=patm, CT0_override=ct0_ovr)
        res = simulate_reactor(species=sp, geometry=geom, conditions=cond)
        results[key] = res
        row = {"scenario_key": key, "scenario": label, **asdict(res.summary)}
        rows.append(row)

    return results, pd.DataFrame(rows)
