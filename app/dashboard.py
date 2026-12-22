"""Dashboard interactivo en Streamlit para sustentación y despliegue en la nube.

Alineado con los principios SSOT, SOLID, DRY y SoC:
- Parámetros y geometría desde `pbr_sim.config` (única fuente de verdad).
- Exportación Excel reutilizando `pbr_sim.workbook.workbook_bytes`.
- Cálculos pesados (Sobol / DE) bajo demanda y cacheados para proteger CPU/RAM.
"""

from __future__ import annotations

import json
import sys
from dataclasses import fields
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import pandas as pd
import streamlit as st

PROJECT_ROOT = Path(__file__).resolve().parents[1]
SRC_PATH = str(PROJECT_ROOT / "src")
if SRC_PATH not in sys.path:
    sys.path.insert(0, SRC_PATH)

from pbr_sim.config import (  # noqa: E402
    DEFAULT_CO2_PPM,
    PRESSURE_JULIACA_ATM,
    PRESSURE_SEA_LEVEL_ATM,
    OperatingConditions,
    get_arthrospira_params,
    get_chlorella_params,
    get_default_geometry,
)
from pbr_sim.optimization import optimize_operation  # noqa: E402
from pbr_sim.reactor import simulate_reactor  # noqa: E402
from pbr_sim.sensitivity import run_sobol_sensitivity  # noqa: E402
from pbr_sim.workbook import workbook_bytes  # noqa: E402

OUTPUTS_TABLES = PROJECT_ROOT / "outputs" / "tables"
OUTPUTS_FIGURES = PROJECT_ROOT / "outputs" / "figures"

EXCEL_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
COLOR_CHLORELLA = "#10B981"
COLOR_ARTHROSPIRA = "#0D9488"
NORMALIZED_CT0_MOL_L = 0.00100

st.set_page_config(
    page_title="Fotobiorreactor CO₂ — UNAJ 2026",
    page_icon="🧪",
    layout="wide",
    menu_items={"Get Help": None, "Report a bug": None, "About": None},
)

# Estilo armonizado con fotobiorreactor-unaj.pages.dev + ocultar barra superior del repo
st.markdown(
    """
    <style>
      [data-testid="stToolbarActions"],
      [data-testid="stStatusWidget"],
      #MainMenu,
      footer {
        display: none !important;
      }
      .block-container {
        padding-top: 4.75rem;
        padding-bottom: 2.5rem;
        max-width: 1380px;
      }
      [data-testid="stMetric"] {
        background: rgba(18, 49, 58, 0.72);
        border: 1px solid rgba(148, 163, 184, 0.2);
        border-top: 3px solid #10B981;
        border-radius: 12px;
        padding: 0.85rem 1rem;
      }
      .pbr-badge {
        display: inline-block;
        font-size: 0.76rem;
        font-weight: 600;
        letter-spacing: 0.04em;
        color: #6EE7B7;
        background: rgba(16, 185, 129, 0.14);
        border: 1px solid rgba(16, 185, 129, 0.35);
        border-radius: 999px;
        padding: 0.24rem 0.72rem;
        margin-bottom: 0.5rem;
      }
      .pbr-channel-link {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 100%;
        padding: 0.52rem 0.85rem;
        border-radius: 10px;
        font-size: 0.86rem;
        font-weight: 600;
        text-decoration: none;
        color: #042F2E !important;
        background: linear-gradient(135deg, #10B981 0%, #14B8A6 100%);
        margin-top: 0.65rem;
      }
      .pbr-channel-link:hover {
        filter: brightness(1.06);
      }
    </style>
    """,
    unsafe_allow_html=True,
)


# ---------------------------------------------------------------------------
# Capa de datos y cálculo cacheado (SoC)
# ---------------------------------------------------------------------------

def _get_species(species_key: str):
    return get_chlorella_params() if species_key == "chlorella" else get_arthrospira_params()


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
    """Ejecuta una simulación cacheada por parámetros primitivos."""
    result = simulate_reactor(
        _get_species(species_key),
        get_default_geometry(),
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


@st.cache_data(show_spinner="Calculando sensibilidad global de Sobol (SALib)…")
def run_cached_sobol(
    pressure_atm: float,
    co2_ppm: float,
    duration_days: float,
    ct0_override: float | None,
    base_samples: int = 128,
) -> pd.DataFrame:
    geom = get_default_geometry()
    frames = []
    for key in ("chlorella", "arthrospira"):
        df = run_sobol_sensitivity(
            _get_species(key),
            geometry=geom,
            base_samples=base_samples,
            duration_days=duration_days,
            pressure_atm=pressure_atm,
            co2_ppm=co2_ppm,
            CT0_override=ct0_override,
        )
        frames.append(df)
    return pd.concat(frames, ignore_index=True)


@st.cache_data(show_spinner="Optimizando operación (Differential Evolution)…")
def run_cached_optimization(
    pressure_atm: float,
    co2_ppm: float,
    duration_days: float,
    ct0_override: float | None,
) -> pd.DataFrame:
    geom = get_default_geometry()
    rows = []
    for key in ("chlorella", "arthrospira"):
        sp = _get_species(key)
        for weight in (0.0, 0.20):
            opt = optimize_operation(
                sp,
                geometry=geom,
                energy_weight=weight,
                duration_days=duration_days,
                pressure_atm=pressure_atm,
                co2_ppm=co2_ppm,
                CT0_override=ct0_override,
            )
            rows.append(
                {
                    item.name: getattr(opt, item.name)
                    for item in fields(opt)
                    if item.name != "simulation"
                }
            )
    return pd.DataFrame(rows)


@st.cache_data(show_spinner=False)
def load_csv_if_exists(path_str: str) -> pd.DataFrame | None:
    path = Path(path_str)
    return pd.read_csv(path) if path.exists() else None


@st.cache_data(show_spinner=False)
def load_bytes_if_exists(path_str: str) -> bytes | None:
    path = Path(path_str)
    return path.read_bytes() if path.exists() else None


def df_to_sheet(name: str, df: pd.DataFrame) -> dict:
    """Convierte un DataFrame al formato esperado por `pbr_sim.workbook.workbook_bytes`."""
    safe_rows = []
    for row in df.itertuples(index=False, name=None):
        safe_rows.append(
            [None if pd.isna(v) else (v.item() if hasattr(v, "item") else v) for v in row]
        )
    return {"name": name[:31], "rows": [[str(c) for c in df.columns], *safe_rows]}


def render_csv_download(label: str, df: pd.DataFrame, filename: str, key: str) -> None:
    st.download_button(
        label=label,
        data=df.to_csv(index=False).encode("utf-8"),
        file_name=filename,
        mime="text/csv",
        key=key,
    )


def render_excel_download(label: str, sheets: list[dict], filename: str, key: str) -> None:
    st.download_button(
        label=label,
        data=workbook_bytes(sheets),
        file_name=filename,
        mime=EXCEL_MIME,
        key=key,
    )


# ---------------------------------------------------------------------------
# Encabezado y controles laterales (SSOT desde config.py)
# ---------------------------------------------------------------------------

geom = get_default_geometry()
chl_defaults = get_chlorella_params()
art_defaults = get_arthrospira_params()

st.markdown(
    '<span class="pbr-badge">UNAJ · OPERACIONES UNITARIAS · MOTOR PYTHON EN LA NUBE</span>',
    unsafe_allow_html=True,
)
st.title("Simulador Bio-Computacional de Fotobiorreactor de Columna de Burbujeo")
st.caption(
    f"Columna {geom.diameter_m:.2f} × {geom.height_m:.2f} m ({geom.working_volume_L:.3f} L útil · 80 %) · "
    f"Juliaca {PRESSURE_JULIACA_ATM:.2f} atm · {int(DEFAULT_CO2_PPM)} ppm CO₂ · "
    "Datos simulados — parámetros no calibrados experimentalmente"
)

with st.sidebar:
    st.markdown(
        '<a class="pbr-channel-link" href="https://fotobiorreactor-unaj.pages.dev/" target="_blank" rel="noopener">'
        "Abrir simulador web 3D ↗</a>",
        unsafe_allow_html=True,
    )
    st.divider()
    st.header("Parámetros de operación")
    jul_label = f"Juliaca — 3,826 m s. n. m. ({PRESSURE_JULIACA_ATM:.2f} atm)"
    sea_label = f"Nivel del mar ({PRESSURE_SEA_LEVEL_ATM:.2f} atm)"
    location = st.radio("Presión atmosférica", [jul_label, sea_label])
    pressure_atm = PRESSURE_JULIACA_ATM if location == jul_label else PRESSURE_SEA_LEVEL_ATM

    scenario_mode = st.radio(
        "Inventario inicial de carbono (CT0)",
        [
            f"Adaptado ({chl_defaults.CT0_default * 1000:.1f} vs {art_defaults.CT0_default * 1000:.1f} mmol/L)",
            f"Normalizado ({NORMALIZED_CT0_MOL_L * 1000:.1f} mmol/L ambos)",
        ],
    )
    ct0_override = None if scenario_mode.startswith("Adaptado") else NORMALIZED_CT0_MOL_L

    st.subheader("Variables compartidas")
    irradiance = st.slider("Intensidad lumínica I (µmol/m²·s)", 50, 250, 120, 5)
    vvm = st.slider("Aireación (vvm)", 0.10, 0.50, 0.20, 0.02)
    co2_ppm = st.slider("CO₂ en aire de entrada (ppm)", 420, 2000, int(DEFAULT_CO2_PPM), 5)
    duration_days = st.slider("Duración del cultivo (días)", 1, 14, 5, 1)

    st.subheader("Temperatura y pH por especie")
    T_chl = st.slider("T Chlorella (°C)", 20.0, 35.0, float(chl_defaults.T_opt), 0.5)
    pH_chl = st.slider("pH Chlorella", 6.5, 8.5, float(chl_defaults.pH_opt), 0.1)
    T_art = st.slider("T Arthrospira (°C)", 20.0, 35.0, float(art_defaults.T_opt), 0.5)
    pH_art = st.slider("pH Arthrospira", 8.5, 10.5, float(art_defaults.pH_opt), 0.1)

tab_sim, tab_esc, tab_sobol, tab_opt, tab_info = st.tabs(
    [
        "Simulador interactivo",
        "Escenarios (6 casos)",
        "Sensibilidad Sobol",
        "Optimización (DE)",
        "Descargas y ficha técnica",
    ]
)

# ---------------------------------------------------------------------------
# Pestaña 1: Simulador interactivo + exportación CSV / Excel (DRY)
# ---------------------------------------------------------------------------
with tab_sim:
    ts_c, sum_c = run_cached_simulation(
        "chlorella", T_chl, float(irradiance), pH_chl, vvm, float(co2_ppm), pressure_atm, float(duration_days), ct0_override
    )
    ts_a, sum_a = run_cached_simulation(
        "arthrospira", T_art, float(irradiance), pH_art, vvm, float(co2_ppm), pressure_atm, float(duration_days), ct0_override
    )

    c1, c2, c3, c4 = st.columns(4)
    c1.metric("Biomasa final Chlorella", f"{sum_c['Xf_g_L']:.3f} g/L", f"PX: {sum_c['productivity_g_L_day']:.4f} g/L·d")
    c2.metric("Biomasa final Arthrospira", f"{sum_a['Xf_g_L']:.3f} g/L", f"PX: {sum_a['productivity_g_L_day']:.4f} g/L·d")
    c3.metric("CO₂ eq. Chlorella", f"{sum_c['co2_eq_biomass_g_L']:.3f} g/L", f"Es: {sum_c['specific_energy_kWh_per_g_co2']:.3f} kWh/g")
    c4.metric("CO₂ eq. Arthrospira", f"{sum_a['co2_eq_biomass_g_L']:.3f} g/L", f"Es: {sum_a['specific_energy_kWh_per_g_co2']:.3f} kWh/g")

    fig, axes = plt.subplots(1, 3, figsize=(14, 4.2))
    panels = [
        ("biomass_g_L", "Biomasa X (g/L)"),
        ("CT_mmol_L", "Carbono inorgánico total CT (mmol/L)"),
        ("co2_eq_biomass_g_L", "CO₂ equivalente incorporado (g/L)"),
    ]
    for ax, (col, title) in zip(axes, panels):
        ax.plot(ts_c["time_days"], ts_c[col], color=COLOR_CHLORELLA, lw=2.2, label="Chlorella vulgaris")
        ax.plot(ts_a["time_days"], ts_a[col], color=COLOR_ARTHROSPIRA, lw=2.2, ls="--", label="Arthrospira platensis")
        ax.set_title(title)
        ax.set_xlabel("Tiempo (días)")
        ax.grid(alpha=0.25)
        ax.legend()

    fig.tight_layout()
    st.pyplot(fig)
    plt.close(fig)

    st.subheader("Indicadores comparativos y cierre de balance de masa")
    summary_df = pd.DataFrame(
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
    st.dataframe(summary_df, use_container_width=True)

    combined_ts = pd.concat(
        [ts_c.assign(especie="Chlorella vulgaris"), ts_a.assign(especie="Arthrospira platensis")],
        ignore_index=True,
    )
    dl1, dl2, _ = st.columns([1.2, 1.4, 2.4])
    with dl1:
        render_csv_download("Descargar series (CSV)", combined_ts, "simulacion_fotobiorreactor.csv", "dl_sim_csv")
    with dl2:
        render_excel_download(
            "Descargar libro Excel (.xlsx)",
            [
                df_to_sheet("Resumen", summary_df),
                df_to_sheet("Chlorella", ts_c),
                df_to_sheet("Arthrospira", ts_a),
            ],
            "simulacion_fotobiorreactor.xlsx",
            "dl_sim_xlsx",
        )

# ---------------------------------------------------------------------------
# Pestaña 2: Escenarios precalculados
# ---------------------------------------------------------------------------
with tab_esc:
    st.subheader("Escenarios comparativos precalculados")
    fig1_path = OUTPUTS_FIGURES / "fig1_dinamica_comparativa.png"
    if fig1_path.exists():
        st.image(str(fig1_path), caption=f"Dinámica comparativa: base, normalizado y Juliaca ({PRESSURE_JULIACA_ATM:.2f} atm)")
    df_esc = load_csv_if_exists(str(OUTPUTS_TABLES / "escenarios_comparativos.csv"))
    if df_esc is not None:
        st.dataframe(df_esc, use_container_width=True)
        render_csv_download("Descargar escenarios_comparativos.csv", df_esc, "escenarios_comparativos.csv", "dl_esc_csv")
    else:
        st.info("No se encontró `outputs/tables/escenarios_comparativos.csv`. Ejecuta `scripts/run_all.py`.")

# ---------------------------------------------------------------------------
# Pestaña 3: Sensibilidad Sobol (precalculado + recálculo opcional cacheado)
# ---------------------------------------------------------------------------
with tab_sobol:
    st.subheader("Análisis de sensibilidad global de Sobol (SALib)")
    st.caption(
        "Muestra por defecto la corrida precalculada para carga instantánea. "
        "Puedes recalcular Sobol con la presión, CO₂, duración y CT0 seleccionados en el panel lateral."
    )
    if st.button("Recalcular Sobol en vivo (SALib, N = 128)", key="btn_run_sobol"):
        df_sobol_live = run_cached_sobol(pressure_atm, float(co2_ppm), float(duration_days), ct0_override, 128)
        st.success(f"Sobol recalculado para {pressure_atm:.2f} atm, {co2_ppm} ppm y {duration_days} días.")
        st.dataframe(df_sobol_live, use_container_width=True)
        render_excel_download(
            "Descargar Sobol en vivo (.xlsx)",
            [df_to_sheet("Sobol_vivo", df_sobol_live)],
            "sensibilidad_sobol_vivo.xlsx",
            "dl_sobol_live_xlsx",
        )

    fig2_path = OUTPUTS_FIGURES / "fig2_sensibilidad_sobol.png"
    if fig2_path.exists():
        st.image(str(fig2_path), caption="Índices de sensibilidad de primer orden (S1) y efecto total (ST)")
    df_sobol = load_csv_if_exists(str(OUTPUTS_TABLES / "sensibilidad_sobol.csv"))
    if df_sobol is not None:
        st.dataframe(df_sobol, use_container_width=True)
        render_csv_download("Descargar sensibilidad_sobol.csv", df_sobol, "sensibilidad_sobol.csv", "dl_sobol_csv")

# ---------------------------------------------------------------------------
# Pestaña 4: Optimización evolutiva (precalculado + recálculo opcional cacheado)
# ---------------------------------------------------------------------------
with tab_opt:
    st.subheader("Optimización bio-computacional (Differential Evolution)")
    st.caption("Optimización monoobjetivo (wE = 0.00) y multiobjetivo (wE = 0.20) con SciPy Differential Evolution.")
    if st.button("Recalcular optimización en vivo (DE)", key="btn_run_opt"):
        df_opt_live = run_cached_optimization(pressure_atm, float(co2_ppm), float(duration_days), ct0_override)
        st.success(f"Optimización recalculada para {pressure_atm:.2f} atm, {co2_ppm} ppm y {duration_days} días.")
        st.dataframe(df_opt_live, use_container_width=True)
        render_excel_download(
            "Descargar optimización en vivo (.xlsx)",
            [df_to_sheet("Optimizacion_vivo", df_opt_live)],
            "optimizacion_vivo.xlsx",
            "dl_opt_live_xlsx",
        )

    fig3_path = OUTPUTS_FIGURES / "fig3_optimizacion_comparativa.png"
    if fig3_path.exists():
        st.image(str(fig3_path), caption="Comparativa entre optimización monoobjetivo y multiobjetivo")
    df_opt = load_csv_if_exists(str(OUTPUTS_TABLES / "optimizacion_resultados.csv"))
    if df_opt is not None:
        st.dataframe(df_opt, use_container_width=True)
        render_csv_download("Descargar optimizacion_resultados.csv", df_opt, "optimizacion_resultados.csv", "dl_opt_csv")

# ---------------------------------------------------------------------------
# Pestaña 5: Ficha técnica y descargas consolidadas
# ---------------------------------------------------------------------------
with tab_info:
    st.subheader("Geometría del fotobiorreactor y parámetros fisiológicos")
    col_g, col_e = st.columns(2)
    with col_g:
        st.markdown("**Geometría de columna de burbujeo**")
        st.dataframe(
            pd.DataFrame(
                [
                    {"Parámetro": "Diámetro interno (m)", "Valor": geom.diameter_m},
                    {"Parámetro": "Altura total (m)", "Valor": geom.height_m},
                    {"Parámetro": "Fracción de trabajo", "Valor": geom.working_fraction},
                    {"Parámetro": "Volumen geométrico (L)", "Valor": round(geom.geometric_volume_L, 3)},
                    {"Parámetro": "Volumen de trabajo (L)", "Valor": round(geom.working_volume_L, 3)},
                ]
            ),
            use_container_width=True,
        )
    with col_e:
        st.markdown("**Parámetros cinéticos base**")
        st.dataframe(
            pd.DataFrame(
                [
                    {
                        "Especie": sp.name,
                        "mu_max (h^-1)": sp.mu_max,
                        "kd (h^-1)": sp.kd,
                        "KI (µmol/m²·s)": sp.K_I,
                        "KC (mol/L)": sp.K_C,
                        "T_opt (°C)": sp.T_opt,
                        "pH_opt": sp.pH_opt,
                        "X0 (g/L)": sp.X0,
                        "CT0 (mol/L)": sp.CT0_default,
                    }
                    for sp in (chl_defaults, art_defaults)
                ]
            ),
            use_container_width=True,
        )

    st.subheader("Descarga de entregables completos")
    xlsx_bytes = load_bytes_if_exists(str(OUTPUTS_TABLES / "resultados_fotobiorreactor.xlsx"))
    if xlsx_bytes is not None:
        st.download_button(
            label="Descargar libro Excel consolidado (resultados_fotobiorreactor.xlsx)",
            data=xlsx_bytes,
            file_name="resultados_fotobiorreactor.xlsx",
            mime=EXCEL_MIME,
        )

    summary_bytes = load_bytes_if_exists(str(OUTPUTS_TABLES / "resumen_ejecucion.json"))
    if summary_bytes is not None:
        with st.expander("Ver resumen_ejecucion.json"):
            st.json(json.loads(summary_bytes.decode("utf-8")))
