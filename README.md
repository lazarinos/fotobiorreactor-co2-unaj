# Simulador Bio-Computacional de Fotobiorreactor de Columna de Burbujeo

Proyecto formativo de **Operaciones Unitarias** — Universidad Nacional de Juliaca (UNAJ), Escuela Profesional de Ingeniería Ambiental y Forestal.

Implementación modular y verificada en Python del modelamiento cinético acoplado, simulación multivariada, análisis de sensibilidad global (Sobol) y optimización evolutiva (`Differential Evolution`) para comparar la biofijación de $\text{CO}_2$ atmosférico entre *Chlorella vulgaris* y *Arthrospira platensis*.

## Arquitectura del proyecto

```text
fotobiorreactor-co2-unaj/
├── src/pbr_sim/
│   ├── config.py        # Geometria (6.283 L), parametros de especies y presion (1.00 vs 0.62 atm)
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
# 1. Crear entorno e instalar dependencias (solo la primera vez)
python -m venv .venv
.\.venv\Scripts\pip install -r requirements.txt
.\.venv\Scripts\pip install -e .[dev]

# 2. Ejecutar pruebas de verificacion fisica y balance de masa
.\.venv\Scripts\pytest -v

# 3. Correr simulaciones, Sobol, optimizacion y generar tablas + graficos
.\.venv\Scripts\python scripts\run_all.py

# 4. Abrir el dashboard interactivo para la sustentacion
.\.venv\Scripts\streamlit run app\dashboard.py
```

## Aplicación web local

Desde la raíz del repositorio, instala las dependencias en tu entorno virtual y arranca el servidor. En Windows, `abrir_web_demo.bat` arranca el mismo servidor en el puerto 8080 después de instalar las dependencias.

```bash
python -m pip install -r requirements.txt
python -m scripts.serve_web
```

Abre [la aplicación local](http://127.0.0.1:8502/#simulador). El servidor escucha en `127.0.0.1`. En GitHub Pages se pueden consultar los análisis de referencia. El recálculo dinámico y la descarga de Excel requieren las rutas Python `/api/analysis` y `/api/excel`.

### Cambios de `feat/reactor-3d-zoom`

- **Simulador.** Vistas 2D y 3D, rotación y zoom, y selección para identificar un componente o todos. La ventana ampliada sincroniza el reactor y las cuatro gráficas con la simulación. Las gráficas muestran coordenadas al pasar el cursor y permiten fijarlas con un clic.
- **Parámetros y comparación.** La duración se puede escribir o ajustar con el deslizador (1–60 días). La comparación incluye los ajustes activos y recalcula los escenarios de referencia con la misma duración. Los parámetros bibliográficos enlazan a su entrada en Referencias.
- **Sobol y optimización.** **Analizar ajustes actuales** recalcula los índices de Sobol, los resultados de evolución diferencial y la superficie de respuesta para ambas especies. El cálculo toma la duración, la presión, el CO₂ y el carbono inorgánico inicial de cada especie. Los factores de operación se evalúan en los rangos del análisis. La interfaz permite alternar el escenario de referencia con el último cálculo de la sesión.
- **Descargas Excel.** La simulación, la comparación, Sobol, la optimización, la verificación y Estudios tienen exportación `.xlsx`. El simulador ofrece además un libro consolidado con condiciones, series, indicadores y resultados de análisis.
- **Verificación (sección 6).** Conserva casos fijos para comprobar la concordancia numérica entre JavaScript y Python. La validación experimental requiere datos de laboratorio.

### Pruebas antes de integrar

```bash
python -m pip install -e '.[dev]'
python -m pytest -v
node --test tests/test_web_model.cjs
```

Para verificar el flujo en la interfaz, cambia la duración, abre la vista ampliada y selecciona un punto en una gráfica. A continuación, ejecuta **Analizar ajustes actuales**, comprueba el escenario que se muestra en Sobol y Optimización y abre el Excel de la simulación.

## Despliegue gratuito en la nube (ambos canales activos)

El proyecto mantiene dos canales coherentes con **la misma fuente de verdad (`src/pbr_sim/config.py`)** y URLs limpias con HTTPS:

1. **Web interactiva rápida (Cloudflare Pages — sin dormirse):**
   - [https://fotobiorreactor-unaj.pages.dev/](https://fotobiorreactor-unaj.pages.dev/)
   - Incluye simulador RK4 en vivo, **reactor 3D con zoom**, portada física 60 fps, `/estudios` (importación CSV/JSON local), `/bitacora` y **descarga Excel (`.xlsx`) 100 % en el navegador**.
2. **Motor Python completo en la nube (Streamlit Community Cloud):**
   - [https://fotobiorreactor-unaj.streamlit.app/](https://fotobiorreactor-unaj.streamlit.app/)
   - Incluye simulación SciPy, **recálculo en vivo de Sobol (`SALib`) y Optimización (`Differential Evolution`)**, escenarios comparativos y descarga Excel con `pbr_sim.workbook.workbook_bytes`.

## Colaboración, multi-agente y flujo hacia `main`

Para trabajar en equipo (humanos o varios agentes de IA en paralelo) sin pisarse cambios ni romper `main`:

- Lee [AGENTS.md](AGENTS.md) para las reglas de coordinación multi-agente, propiedad de módulos, integración secuencial hacia `main` y prevención de sobrescrituras (*regla anti-Pantera Rosa*).
- Lee [CONTRIBUTING.md](CONTRIBUTING.md) para el flujo de ramas, `rebase` preventivo y verificación obligatoria con `pytest`.
