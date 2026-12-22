# Simulador Bio-Computacional de Fotobiorreactor de Columna de Burbujeo

Proyecto formativo de **Operaciones Unitarias** — Universidad Nacional de Juliaca (UNAJ), Escuela Profesional de Ingeniería Ambiental y Forestal.

Implementación modular y verificada en Python del modelamiento cinético acoplado, simulación multivariada, análisis de sensibilidad global (Sobol) y optimización evolutiva (`Differential Evolution`) para comparar la biofijación de $\text{CO}_2$ atmosférico entre *Chlorella vulgaris* y *Arthrospira platensis*.

## Arquitectura del proyecto

```text
fotobiorreactor-co2-unaj/
├── src/pbr_sim/
│   ├── config.py        # Geometria (6.283 L), parametros de especies y presion (1.00 vs 0.64 atm)
│   ├── chemistry.py     # Equilibrio carbonato (alpha0), ley de Henry, cota gaseosa y kLa(vvm)
│   ├── kinetics.py      # Cinetica multiplicativa (fI, fC, fT, fpH)
│   ├── energy.py        # Consumo energetico (compresion isotermica + iluminacion LED)
│   ├── reactor.py       # Integracion EDOs (SciPy solve_ivp BDF) y cierre de balance de masa
│   ├── scenarios.py     # Escenarios: base adaptado, normalizado y altitud Juliaca
│   ├── sensitivity.py   # Sensibilidad global Sobol (SALib: S1 y ST)
│   ├── optimization.py  # Optimizacion monoobjetivo y multiobjetivo (Differential Evolution)
│   └── plotting.py      # Graficos cientificos en 300 DPI
├── scripts/run_all.py   # Ejecuta todo el pipeline y exporta tablas CSV/Excel y figuras
├── app/dashboard.py     # Tablero interactivo en Streamlit para exposicion en vivo
├── tests/test_physics.py# Pruebas unitarias de verificacion fisica y balances
└── outputs/
    ├── figures/         # Graficos PNG en 300 DPI listos para el informe Word
    └── tables/          # CSV, Excel unificado y resumen JSON
```

## Uso rápido (Windows)

```powershell
# 1. Ejecutar pruebas de verificacion fisica y balance de masa
.\.venv\Scripts\pytest -v

# 2. Correr simulaciones, Sobol, optimizacion y generar tablas + graficos
.\.venv\Scripts\python scripts\run_all.py

# 3. Abrir el dashboard interactivo para la sustentacion
.\.venv\Scripts\streamlit run app\dashboard.py
```

## Colaboración, multi-agente y flujo hacia `main`

Para trabajar en equipo (humanos o varios agentes de IA en paralelo) sin pisarse cambios ni romper `main`:

- Lee [AGENTS.md](AGENTS.md) para las reglas de coordinación multi-agente, propiedad de módulos, integración secuencial hacia `main` y prevención de sobrescrituras (*regla anti-Pantera Rosa*).
- Lee [CONTRIBUTING.md](CONTRIBUTING.md) para el flujo de ramas, `rebase` preventivo y verificación obligatoria con `pytest`.
