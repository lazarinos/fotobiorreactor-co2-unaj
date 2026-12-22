"""Generacion de graficos cientificos en alta resolucion (300 DPI) para informe."""

from __future__ import annotations

from pathlib import Path

import matplotlib.pyplot as plt
import numpy as np
import pandas as pd

from .optimization import OptimizationOutcome
from .reactor import SimulationResult

COLORS = {
    "chlorella": "#1b7f5a",
    "arthrospira": "#1d5fa7",
    "accent": "#d97706",
    "muted": "#64748b",
}


def _configure_style() -> None:
    plt.rcParams.update(
        {
            "font.family": "DejaVu Sans",
            "font.size": 10,
            "axes.titlesize": 11,
            "axes.titleweight": "bold",
            "axes.labelsize": 10,
            "axes.spines.top": False,
            "axes.spines.right": False,
            "axes.grid": True,
            "grid.alpha": 0.25,
            "legend.frameon": True,
            "legend.framealpha": 0.9,
        }
    )


def plot_comparative_dynamics(
    results: dict[str, SimulationResult],
    output_path: Path,
) -> Path:
    """Figura 1: Evolucion de biomasa, CT y CO2 equivalente (Base vs Normalizado)."""
    _configure_style()
    fig, axes = plt.subplots(2, 2, figsize=(12, 8), dpi=300)

    c_base = results["base_1atm_chlorella"].timeseries
    a_base = results["base_1atm_arthrospira"].timeseries
    c_norm = results["norm_1atm_chlorella"].timeseries
    a_norm = results["norm_1atm_arthrospira"].timeseries

    # Panel A: Biomasa escenario base adaptado
    ax = axes[0, 0]
    ax.plot(c_base["time_days"], c_base["biomass_g_L"], color=COLORS["chlorella"], lw=2.2, label="Chlorella vulgaris")
    ax.plot(a_base["time_days"], a_base["biomass_g_L"], color=COLORS["arthrospira"], lw=2.2, label="Arthrospira platensis")
    ax.set_title("A) Biomasa - Escenario base adaptado (1.00 atm)")
    ax.set_xlabel("Tiempo (dias)")
    ax.set_ylabel("Biomasa X (g/L)")
    ax.legend()

    # Panel B: Biomasa escenario normalizado
    ax = axes[0, 1]
    ax.plot(c_norm["time_days"], c_norm["biomass_g_L"], color=COLORS["chlorella"], lw=2.2, label="Chlorella vulgaris")
    ax.plot(a_norm["time_days"], a_norm["biomass_g_L"], color=COLORS["arthrospira"], lw=2.2, label="Arthrospira platensis")
    ax.set_title("B) Biomasa - Escenario normalizado (mismo CT0)")
    ax.set_xlabel("Tiempo (dias)")
    ax.set_ylabel("Biomasa X (g/L)")
    ax.legend()

    # Panel C: Carbono inorganico total CT (Base adaptado)
    ax = axes[1, 0]
    ax.plot(c_base["time_days"], c_base["CT_mmol_L"], color=COLORS["chlorella"], lw=2.2, label="Chlorella vulgaris")
    ax.plot(a_base["time_days"], a_base["CT_mmol_L"], color=COLORS["arthrospira"], lw=2.2, label="Arthrospira platensis")
    ax.set_title("C) Carbono inorganico disuelto CT (Base adaptado)")
    ax.set_xlabel("Tiempo (dias)")
    ax.set_ylabel("CT (mmol/L)")
    ax.legend()

    # Panel D: CO2 equivalente incorporado en biomasa (Nivel del mar vs Juliaca)
    ax = axes[1, 1]
    c_jul = results["juliaca_064atm_chlorella"].timeseries
    a_jul = results["juliaca_064atm_arthrospira"].timeseries
    ax.plot(c_base["time_days"], c_base["co2_eq_biomass_g_L"], color=COLORS["chlorella"], lw=2.2, label="Chlorella (1.00 atm)")
    ax.plot(c_jul["time_days"], c_jul["co2_eq_biomass_g_L"], color=COLORS["chlorella"], lw=1.8, ls="--", label="Chlorella (Juliaca 0.62 atm)")
    ax.plot(a_base["time_days"], a_base["co2_eq_biomass_g_L"], color=COLORS["arthrospira"], lw=2.2, label="Arthrospira (1.00 atm)")
    ax.plot(a_jul["time_days"], a_jul["co2_eq_biomass_g_L"], color=COLORS["arthrospira"], lw=1.8, ls="--", label="Arthrospira (Juliaca 0.62 atm)")
    ax.set_title("D) Fijacion equivalente de CO2: Nivel del mar vs. Juliaca")
    ax.set_xlabel("Tiempo (dias)")
    ax.set_ylabel("CO2 equivalente en biomasa (g/L)")
    ax.legend(fontsize=8.5)

    fig.suptitle(
        "Dinamica del Fotobiorreactor de Columna de Burbujeo (6.283 L, 5 dias)",
        fontsize=13,
        fontweight="bold",
        y=0.99,
    )
    fig.tight_layout(rect=[0, 0, 1, 0.96])
    output_path.parent.mkdir(parents=True, exist_ok=True)
    fig.savefig(output_path, dpi=300)
    plt.close(fig)
    return output_path


def plot_sobol_indices(
    sobol_chlorella: pd.DataFrame,
    sobol_arthrospira: pd.DataFrame,
    output_path: Path,
) -> Path:
    """Figura 2: Indices de sensibilidad global de Sobol (S1 y ST) para ambas especies."""
    _configure_style()
    fig, axes = plt.subplots(1, 2, figsize=(12, 4.8), dpi=300, sharey=True)

    for ax, df, title, color in [
        (axes[0], sobol_chlorella, "Chlorella vulgaris", COLORS["chlorella"]),
        (axes[1], sobol_arthrospira, "Arthrospira platensis", COLORS["arthrospira"]),
    ]:
        y_pos = np.arange(len(df))
        height = 0.36
        ax.barh(y_pos - height / 2, df["S1"], height=height, xerr=df["S1_conf"], color=color, alpha=0.85, label="S1 (Primer orden)")
        ax.barh(y_pos + height / 2, df["ST"], height=height, xerr=df["ST_conf"], color=COLORS["accent"], alpha=0.85, label="ST (Efecto total)")
        ax.set_yticks(y_pos)
        ax.set_yticklabels(df["variable"])
        ax.invert_yaxis()
        ax.set_xlabel("Indice de sensibilidad de Sobol")
        ax.set_xlim(0, max(1.05, float(df["ST"].max()) * 1.15))
        ax.set_title(title)
        ax.legend(loc="lower right", fontsize=8.5)

    fig.suptitle(
        "Analisis de Sensibilidad Global de Sobol sobre la Fijacion Equivalente de CO2",
        fontsize=12.5,
        fontweight="bold",
    )
    fig.tight_layout(rect=[0, 0, 1, 0.94])
    output_path.parent.mkdir(parents=True, exist_ok=True)
    fig.savefig(output_path, dpi=300)
    plt.close(fig)
    return output_path


def plot_optimization_comparison(
    outcomes: list[OptimizationOutcome],
    output_path: Path,
) -> Path:
    """Figura 3: Comparacion entre optimizacion monoobjetivo y multiobjetivo (CO2 vs Energia)."""
    _configure_style()
    fig, axes = plt.subplots(1, 2, figsize=(11.5, 4.8), dpi=300)

    labels = [f"{o.species_name.split()[0]}\n{o.mode}" for o in outcomes]
    co2_vals = [o.co2_eq_biomass_g_L for o in outcomes]
    energy_vals = [o.specific_energy_kWh_per_g_co2 for o in outcomes]
    bar_colors = [
        COLORS["chlorella"] if "Chlorella" in o.species_name else COLORS["arthrospira"]
        for o in outcomes
    ]

    x = np.arange(len(labels))
    axes[0].bar(x, co2_vals, color=bar_colors, alpha=0.9, width=0.58)
    axes[0].set_xticks(x)
    axes[0].set_xticklabels(labels, fontsize=8.5)
    axes[0].set_ylabel("CO2 equivalente en biomasa (g/L)")
    axes[0].set_title("A) Captura maxima de CO2 (5 dias)")
    for i, v in enumerate(co2_vals):
        axes[0].text(i, v + 0.015, f"{v:.3f}", ha="center", va="bottom", fontsize=8.5, fontweight="bold")

    axes[1].bar(x, energy_vals, color=bar_colors, alpha=0.75, width=0.58, hatch="//")
    axes[1].set_xticks(x)
    axes[1].set_xticklabels(labels, fontsize=8.5)
    axes[1].set_ylabel("Consumo energetico especifico (kWh / g CO2)")
    axes[1].set_title("B) Eficiencia energetica (menor es mejor)")
    for i, v in enumerate(energy_vals):
        axes[1].text(i, v + 0.01, f"{v:.3f}", ha="center", va="bottom", fontsize=8.5, fontweight="bold")

    fig.suptitle(
        "Optimizacion Bio-Computacional (Differential Evolution): Monoobjetivo vs. Multiobjetivo",
        fontsize=12.5,
        fontweight="bold",
    )
    fig.tight_layout(rect=[0, 0, 1, 0.94])
    output_path.parent.mkdir(parents=True, exist_ok=True)
    fig.savefig(output_path, dpi=300)
    plt.close(fig)
    return output_path
