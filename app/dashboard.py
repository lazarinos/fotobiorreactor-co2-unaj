"""Dashboard interactivo en Streamlit para la sustentacion del fotobiorreactor."""

from __future__ import annotations

import matplotlib.pyplot as plt
import pandas as pd
import streamlit as st

from pbr_sim.config import (
    PRESSURE_JULIACA_ATM,
    PRESSURE_SEA_LEVEL_ATM,
    OperatingConditions,
    ReactorGeometry,
    get_arthrospira_params,
    get_chlorella_params,
)
from pbr_sim.reactor import simulate_reactor

st.set_page_config(
    page_title="Simulador Fotobiorreactor CO2 - UNAJ",
    page_icon="🧪",
    layout="wide",
)

st.title("Simulador Bio-Computacional de Fotobiorreactor de Columna de Burbujeo")
st.caption(
    "Universidad Nacional de Juliaca (UNAJ) — Operaciones Unitarias | "
    "Comparativa dinamica de Chlorella vulgaris vs. Arthrospira platensis"
)

with st.sidebar:
    st.header("Parametros de Operacion")
    location = st.radio(
        "Presion atmosferica",
        ["Nivel del mar (1.00 atm)", "Juliaca — 3,824 m s. n. m. (0.64 atm)"],
    )
    pressure_atm = PRESSURE_SEA_LEVEL_ATM if "1.00" in location else PRESSURE_JULIACA_ATM

    scenario_mode = st.radio(
        "Inventario inicial de carbono (CT0)",
        ["Adaptado al medio (0.2 vs 2.0 mmol/L)", "Normalizado (1.0 mmol/L ambos)"],
    )
    ct0_override = None if "Adaptado" in scenario_mode else 0.00100

    st.subheader("Variables compartidas")
    irradiance = st.slider("Intensidad luminica I (umol/m2·s)", 50, 250, 120, 5)
    vvm = st.slider("Aireacion (vvm)", 0.10, 0.50, 0.20, 0.02)
    co2_ppm = st.slider("CO2 en aire de entrada (ppm)", 420, 2000, 420, 20)
    duration_days = st.slider("Duracion del cultivo (dias)", 1, 14, 5, 1)

    st.subheader("Temperatura y pH por especie")
    T_chl = st.slider("T Chlorella (°C)", 20.0, 35.0, 26.0, 0.5)
    pH_chl = st.slider("pH Chlorella", 6.5, 8.5, 7.5, 0.1)
    T_art = st.slider("T Arthrospira (°C)", 20.0, 35.0, 30.0, 0.5)
    pH_art = st.slider("pH Arthrospira", 8.5, 10.5, 9.5, 0.1)

geom = ReactorGeometry(diameter_m=0.10, height_m=1.00, working_fraction=0.80)
chl = get_chlorella_params()
art = get_arthrospira_params()

res_c = simulate_reactor(
    chl,
    geom,
    OperatingConditions(
        temperature_C=T_chl,
        irradiance_umol=float(irradiance),
        pH=pH_chl,
        vvm=vvm,
        co2_ppm=float(co2_ppm),
        pressure_atm=pressure_atm,
        duration_days=float(duration_days),
        CT0_override=ct0_override,
    ),
)
res_a = simulate_reactor(
    art,
    geom,
    OperatingConditions(
        temperature_C=T_art,
        irradiance_umol=float(irradiance),
        pH=pH_art,
        vvm=vvm,
        co2_ppm=float(co2_ppm),
        pressure_atm=pressure_atm,
        duration_days=float(duration_days),
        CT0_override=ct0_override,
    ),
)

c1, c2, c3, c4 = st.columns(4)
c1.metric("Biomasa final Chlorella", f"{res_c.summary.Xf_g_L:.3f} g/L", f"PX: {res_c.summary.productivity_g_L_day:.4f} g/L·d")
c2.metric("Biomasa final Arthrospira", f"{res_a.summary.Xf_g_L:.3f} g/L", f"PX: {res_a.summary.productivity_g_L_day:.4f} g/L·d")
c3.metric("CO2 eq. Chlorella", f"{res_c.summary.co2_eq_biomass_g_L:.3f} g/L", f"Es: {res_c.summary.specific_energy_kWh_per_g_co2:.3f} kWh/g")
c4.metric("CO2 eq. Arthrospira", f"{res_a.summary.co2_eq_biomass_g_L:.3f} g/L", f"Es: {res_a.summary.specific_energy_kWh_per_g_co2:.3f} kWh/g")

fig, axes = plt.subplots(1, 3, figsize=(14, 4.2))
axes[0].plot(res_c.timeseries["time_days"], res_c.timeseries["biomass_g_L"], color="#1b7f5a", lw=2.2, label="Chlorella vulgaris")
axes[0].plot(res_a.timeseries["time_days"], res_a.timeseries["biomass_g_L"], color="#1d5fa7", lw=2.2, label="Arthrospira platensis")
axes[0].set_title("Biomasa X (g/L)")
axes[0].set_xlabel("Tiempo (dias)")
axes[0].grid(alpha=0.25)
axes[0].legend()

axes[1].plot(res_c.timeseries["time_days"], res_c.timeseries["CT_mmol_L"], color="#1b7f5a", lw=2.2, label="Chlorella")
axes[1].plot(res_a.timeseries["time_days"], res_a.timeseries["CT_mmol_L"], color="#1d5fa7", lw=2.2, label="Arthrospira")
axes[1].set_title("Carbono inorganico total CT (mmol/L)")
axes[1].set_xlabel("Tiempo (dias)")
axes[1].grid(alpha=0.25)
axes[1].legend()

axes[2].plot(res_c.timeseries["time_days"], res_c.timeseries["co2_eq_biomass_g_L"], color="#1b7f5a", lw=2.2, label="Chlorella")
axes[2].plot(res_a.timeseries["time_days"], res_a.timeseries["co2_eq_biomass_g_L"], color="#1d5fa7", lw=2.2, label="Arthrospira")
axes[2].set_title("CO2 equivalente incorporado (g/L)")
axes[2].set_xlabel("Tiempo (dias)")
axes[2].grid(alpha=0.25)
axes[2].legend()

fig.tight_layout()
st.pyplot(fig)

st.subheader("Tabla comparativa de indicadores y cierre de balance de masa")
table = pd.DataFrame(
    [
        {
            "Especie": r.summary.species_name,
            "kLa (h^-1)": round(r.summary.kLa_h, 2),
            "X final (g/L)": round(r.summary.Xf_g_L, 4),
            "Productividad (g/L·d)": round(r.summary.productivity_g_L_day, 4),
            "CO2 eq. biomasa (g/L)": round(r.summary.co2_eq_biomass_g_L, 4),
            "CO2 atm. fijado (g/L)": round(r.summary.co2_atm_fixed_g_L, 4),
            "Eficiencia CO2 (%)": round(r.summary.co2_utilization_eff_pct, 2),
            "Energia total (kWh)": round(r.summary.total_energy_kWh, 4),
            "Es (kWh/g CO2)": round(r.summary.specific_energy_kWh_per_g_co2, 4),
            "Error balance (mol/L)": f"{r.summary.mass_balance_error_mol_L:.2e}",
        }
        for r in (res_c, res_a)
    ]
)
st.dataframe(table, use_container_width=True)
