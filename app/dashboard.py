"""Dashboard interactivo en Streamlit para la sustentacion y despliegue web."""

from __future__ import annotations

import json
import sys
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import pandas as pd
import streamlit as st

PROJECT_ROOT = Path(__file__).resolve().parents[1]
OUTPUTS_TABLES = PROJECT_ROOT / "outputs" / "tables"
OUTPUTS_FIGURES = PROJECT_ROOT / "outputs" / "figures"

try:
    from pbr_sim.config import (
        PRESSURE_JULIACA_ATM,
        PRESSURE_SEA_LEVEL_ATM,
        OperatingConditions,
        get_arthrospira_params,
        get_chlorella_params,
        get_default_geometry,
    )
    from pbr_sim.reactor import simulate_reactor
except ModuleNotFoundError:
    src_path = str(PROJECT_ROOT / "src")
    if src_path not in sys.path:
        sys.path.insert(0, src_path)
    from pbr_sim.config import (
        PRESSURE_JULIACA_ATM,
        PRESSURE_SEA_LEVEL_ATM,
        OperatingConditions,
        get_arthrospira_params,
        get_chlorella_params,
        get_default_geometry,
    )
    from pbr_sim.reactor import simulate_reactor


st.set_page_config(
    page_title="Simulador Fotobiorreactor CO2 - UNAJ",
    page_icon="🧪",
    layout="wide",
)


@st.cache_data(show_spinner=False)
def run_cached_simulation(
    species_key: str,
    temperature_C: float,
    irradiance_umol: float,
    pH: float,
    vvm: float,
    co2_ppm: float,
    pressure_atm: float,
    duration_days: float,
    ct0_override: float | None,
) -> tuple[pd.DataFrame, dict]:
    """Ejecuta una simulacion cacheada por parametros primitivos."""
    geom = get_default_geometry()
    species = get_chlorella_params() if species_key == "chlorella" else get_arthrospira_params()
    result = simulate_reactor(
        species,
        geom,
        OperatingConditions(
            temperature_C=temperature_C,
            irradiance_umol=irradiance_umol,
            pH=pH,
            vvm=vvm,
            co2_ppm=co2_ppm,
            pressure_atm=pressure_atm,
            duration_days=duration_days,
            CT0_override=ct0_override,
        ),
    )
    s = result.summary
    summary_dict = {
        "species_name": s.species_name,
        "kLa_h": s.kLa_h,
        "Xf_g_L": s.Xf_g_L,
        "productivity_g_L_day": s.productivity_g_L_day,
        "co2_eq_biomass_g_L": s.co2_eq_biomass_g_L,
        "co2_atm_fixed_g_L": s.co2_atm_fixed_g_L,
        "co2_atm_transferred_g_L": s.co2_atm_transferred_g_L,
        "co2_utilization_eff_pct": s.co2_utilization_eff_pct,
        "total_energy_kWh": s.total_energy_kWh,
        "specific_energy_kWh_per_g_co2": s.specific_energy_kWh_per_g_co2,
        "mass_balance_error_mol_L": s.mass_balance_error_mol_L,
    }
    return result.timeseries.copy(), summary_dict


@st.cache_data(show_spinner=False)
def load_csv_if_exists(path_str: str) -> pd.DataFrame | None:
    path = Path(path_str)
    if not path.exists():
        return None
    return pd.read_csv(path)


@st.cache_data(show_spinner=False)
def load_bytes_if_exists(path_str: str) -> bytes | None:
    path = Path(path_str)
    if not path.exists():
        return None
    return path.read_bytes()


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

tab_sim, tab_esc, tab_sobol, tab_opt, tab_info = st.tabs(
    [
        "Simulador Interactivo",
        "Escenarios (6 casos)",
        "Sensibilidad Sobol",
        "Optimizacion (DE)",
        "Descargas y Ficha Tecnica",
    ]
)

with tab_sim:
    ts_c, sum_c = run_cached_simulation(
        "chlorella",
        T_chl,
        float(irradiance),
        pH_chl,
        vvm,
        float(co2_ppm),
        pressure_atm,
        float(duration_days),
        ct0_override,
    )
    ts_a, sum_a = run_cached_simulation(
        "arthrospira",
        T_art,
        float(irradiance),
        pH_art,
        vvm,
        float(co2_ppm),
        pressure_atm,
        float(duration_days),
        ct0_override,
    )

    c1, c2, c3, c4 = st.columns(4)
    c1.metric(
        "Biomasa final Chlorella",
        f"{sum_c['Xf_g_L']:.3f} g/L",
        f"PX: {sum_c['productivity_g_L_day']:.4f} g/L·d",
    )
    c2.metric(
        "Biomasa final Arthrospira",
        f"{sum_a['Xf_g_L']:.3f} g/L",
        f"PX: {sum_a['productivity_g_L_day']:.4f} g/L·d",
    )
    c3.metric(
        "CO2 eq. Chlorella",
        f"{sum_c['co2_eq_biomass_g_L']:.3f} g/L",
        f"Es: {sum_c['specific_energy_kWh_per_g_co2']:.3f} kWh/g",
    )
    c4.metric(
        "CO2 eq. Arthrospira",
        f"{sum_a['co2_eq_biomass_g_L']:.3f} g/L",
        f"Es: {sum_a['specific_energy_kWh_per_g_co2']:.3f} kWh/g",
    )

    fig, axes = plt.subplots(1, 3, figsize=(14, 4.2))
    axes[0].plot(ts_c["time_days"], ts_c["biomass_g_L"], color="#1b7f5a", lw=2.2, label="Chlorella vulgaris")
    axes[0].plot(ts_a["time_days"], ts_a["biomass_g_L"], color="#1d5fa7", lw=2.2, label="Arthrospira platensis")
    axes[0].set_title("Biomasa X (g/L)")
    axes[0].set_xlabel("Tiempo (dias)")
    axes[0].grid(alpha=0.25)
    axes[0].legend()

    axes[1].plot(ts_c["time_days"], ts_c["CT_mmol_L"], color="#1b7f5a", lw=2.2, label="Chlorella")
    axes[1].plot(ts_a["time_days"], ts_a["CT_mmol_L"], color="#1d5fa7", lw=2.2, label="Arthrospira")
    axes[1].set_title("Carbono inorganico total CT (mmol/L)")
    axes[1].set_xlabel("Tiempo (dias)")
    axes[1].grid(alpha=0.25)
    axes[1].legend()

    axes[2].plot(ts_c["time_days"], ts_c["co2_eq_biomass_g_L"], color="#1b7f5a", lw=2.2, label="Chlorella")
    axes[2].plot(ts_a["time_days"], ts_a["co2_eq_biomass_g_L"], color="#1d5fa7", lw=2.2, label="Arthrospira")
    axes[2].set_title("CO2 equivalente incorporado (g/L)")
    axes[2].set_xlabel("Tiempo (dias)")
    axes[2].grid(alpha=0.25)
    axes[2].legend()

    fig.tight_layout()
    st.pyplot(fig)
    plt.close(fig)

    st.subheader("Tabla comparativa de indicadores y cierre de balance de masa")
    table = pd.DataFrame(
        [
            {
                "Especie": s["species_name"],
                "kLa (h^-1)": round(s["kLa_h"], 2),
                "X final (g/L)": round(s["Xf_g_L"], 4),
                "Productividad (g/L·d)": round(s["productivity_g_L_day"], 4),
                "CO2 eq. biomasa (g/L)": round(s["co2_eq_biomass_g_L"], 4),
                "CO2 atm. fijado (g/L)": round(s["co2_atm_fixed_g_L"], 4),
                "CO2 transferido (g/L)": round(s["co2_atm_transferred_g_L"], 4),
                "Eficiencia CO2 (%)": round(s["co2_utilization_eff_pct"], 2),
                "Energia total (kWh)": round(s["total_energy_kWh"], 4),
                "Es (kWh/g CO2)": round(s["specific_energy_kWh_per_g_co2"], 4),
                "Error balance (mol/L)": f"{s['mass_balance_error_mol_L']:.2e}",
            }
            for s in (sum_c, sum_a)
        ]
    )
    st.dataframe(table, width="stretch")

    combined_ts = pd.concat(
        [ts_c.assign(especie="Chlorella vulgaris"), ts_a.assign(especie="Arthrospira platensis")],
        ignore_index=True,
    )
    st.download_button(
        label="Descargar serie temporal simulada (CSV)",
        data=combined_ts.to_csv(index=False).encode("utf-8"),
        file_name="simulacion_fotobiorreactor_interactiva.csv",
        mime="text/csv",
    )

with tab_esc:
    st.subheader("Escenarios comparativos precalculados")
    esc_path = OUTPUTS_TABLES / "escenarios_comparativos.csv"
    df_esc = load_csv_if_exists(str(esc_path))
    fig1_path = OUTPUTS_FIGURES / "fig1_dinamica_comparativa.png"
    if fig1_path.exists():
        st.image(str(fig1_path), caption="Dinamica comparativa de los escenarios base, normalizado y Juliaca (0.64 atm)")
    if df_esc is not None:
        st.dataframe(df_esc, width="stretch")
        st.download_button(
            label="Descargar escenarios_comparativos.csv",
            data=df_esc.to_csv(index=False).encode("utf-8"),
            file_name="escenarios_comparativos.csv",
            mime="text/csv",
        )
    else:
        st.info("No se encontro `outputs/tables/escenarios_comparativos.csv`. Ejecuta `scripts/run_all.py`.")

with tab_sobol:
    st.subheader("Analisis de sensibilidad global de Sobol (SALib)")
    st.caption(
        "Resultados precalculados para proteger CPU/RAM en despliegue web gratuito. "
        "Nota tecnica: en la corrida actual (base_samples=256), los indices de kLa y vvm presentan "
        "intervalos de confianza mayores que el valor estimado; para publicacion final se recomienda aumentar el muestreo."
    )
    fig2_path = OUTPUTS_FIGURES / "fig2_sensibilidad_sobol.png"
    if fig2_path.exists():
        st.image(str(fig2_path), caption="Indices de sensibilidad de primer orden (S1) y efecto total (ST)")
    sobol_path = OUTPUTS_TABLES / "sensibilidad_sobol.csv"
    df_sobol = load_csv_if_exists(str(sobol_path))
    if df_sobol is not None:
        st.dataframe(df_sobol, width="stretch")
        st.download_button(
            label="Descargar sensibilidad_sobol.csv",
            data=df_sobol.to_csv(index=False).encode("utf-8"),
            file_name="sensibilidad_sobol.csv",
            mime="text/csv",
        )
    else:
        st.info("No se encontro `outputs/tables/sensibilidad_sobol.csv`. Ejecuta `scripts/run_all.py`.")

with tab_opt:
    st.subheader("Optimizacion bio-computacional (Differential Evolution)")
    fig3_path = OUTPUTS_FIGURES / "fig3_optimizacion_comparativa.png"
    if fig3_path.exists():
        st.image(str(fig3_path), caption="Comparativa entre optimizacion monoobjetivo (Max CO2) y multiobjetivo (wE=0.25)")
    opt_path = OUTPUTS_TABLES / "optimizacion_resultados.csv"
    df_opt = load_csv_if_exists(str(opt_path))
    if df_opt is not None:
        st.dataframe(df_opt, width="stretch")
        st.download_button(
            label="Descargar optimizacion_resultados.csv",
            data=df_opt.to_csv(index=False).encode("utf-8"),
            file_name="optimizacion_resultados.csv",
            mime="text/csv",
        )
    else:
        st.info("No se encontro `outputs/tables/optimizacion_resultados.csv`. Ejecuta `scripts/run_all.py`.")

with tab_info:
    st.subheader("Geometria del fotobiorreactor y parametros fisiologicos")
    geom = get_default_geometry()
    chl = get_chlorella_params()
    art = get_arthrospira_params()

    col_g, col_e = st.columns(2)
    with col_g:
        st.markdown("**Geometria de columna de burbujeo**")
        st.dataframe(
            pd.DataFrame(
                [
                    {"Parametro": "Diametro interno (m)", "Valor": geom.diameter_m},
                    {"Parametro": "Altura util (m)", "Valor": geom.height_m},
                    {"Parametro": "Fraccion de trabajo", "Valor": geom.working_fraction},
                    {"Parametro": "Volumen geometrico (L)", "Valor": round(geom.geometric_volume_L, 3)},
                    {"Parametro": "Volumen de trabajo (L)", "Valor": round(geom.working_volume_L, 3)},
                ]
            ),
            width="stretch",
        )
    with col_e:
        st.markdown("**Parametros cineticos base**")
        st.dataframe(
            pd.DataFrame(
                [
                    {
                        "Especie": sp.name,
                        "mu_max (h^-1)": sp.mu_max,
                        "kd (h^-1)": sp.kd,
                        "KI (umol/m2·s)": sp.K_I,
                        "KC (mol/L)": sp.K_C,
                        "T_opt (°C)": sp.T_opt,
                        "pH_opt": sp.pH_opt,
                        "X0 (g/L)": sp.X0,
                        "CT0 (mol/L)": sp.CT0_default,
                    }
                    for sp in (chl, art)
                ]
            ),
            width="stretch",
        )

    st.subheader("Descarga de entregables completos")
    xlsx_path = OUTPUTS_TABLES / "resultados_fotobiorreactor.xlsx"
    xlsx_bytes = load_bytes_if_exists(str(xlsx_path))
    if xlsx_bytes is not None:
        st.download_button(
            label="Descargar libro Excel (resultados_fotobiorreactor.xlsx)",
            data=xlsx_bytes,
            file_name="resultados_fotobiorreactor.xlsx",
            mime="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        )

    summary_path = OUTPUTS_TABLES / "resumen_ejecucion.json"
    summary_bytes = load_bytes_if_exists(str(summary_path))
    if summary_bytes is not None:
        with st.expander("Ver resumen_ejecucion.json"):
            st.json(json.loads(summary_bytes.decode("utf-8")))
