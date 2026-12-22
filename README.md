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

## Instalación y uso en Windows

### 1. Instala Visual Studio Code, Python y Git

1. Instala Visual Studio Code para Windows con la opción **User Setup**. [Instalador y guía oficial de VS Code](https://code.visualstudio.com/docs/setup/windows#install-with-the-windows-installer).
2. Instala **Python 3.12**. Si usas el **Python install manager**, abre una terminal nueva y ejecuta `py install 3.12`. Si usas el instalador clásico de Python 3.12, selecciona el de tu arquitectura y marca **Add python.exe to PATH** si aparece. [Descargas oficiales de Python para Windows](https://www.python.org/downloads/windows/) · [Guía del administrador de Python](https://docs.python.org/3/using/windows.html#installing-runtimes).
3. Instala Git for Windows con las opciones predeterminadas. [Descarga de Git para Windows](https://git-scm.com/download/win).
4. En VS Code abre **Extensiones** con `Ctrl+Shift+X` e instala **Python**, de Microsoft (`ms-python.python`). Para abrir el cuaderno localmente, instala además **Jupyter** (`ms-toolsai.jupyter`). [Extensión Python](https://marketplace.visualstudio.com/items?itemName=ms-python.python) · [Extensión Jupyter](https://marketplace.visualstudio.com/items?itemName=ms-toolsai.jupyter).

Abre una ventana nueva de **PowerShell** y comprueba las instalaciones.

```powershell
code --version
py -3.12 --version
git --version
```

### 2. Descarga el proyecto y ábrelo en VS Code

Desde PowerShell, sitúate en la carpeta donde quieres guardar el proyecto. Para obtener la rama de integración del simulador, ejecuta los siguientes comandos. Si el equipo te indicó otra rama, usa su nombre en `--branch`.

```powershell
git clone --branch codex/integracion-reactor-3d https://github.com/lazarinos/fotobiorreactor-co2-unaj.git
cd fotobiorreactor-co2-unaj
code .
```

Si ya tienes el proyecto descargado o `code` no aparece en PowerShell, abre VS Code y usa **Archivo → Abrir carpeta**. Selecciona `fotobiorreactor-co2-unaj`, la carpeta que contiene `pyproject.toml` y `README.md`. A partir de aquí, ejecuta los comandos en **Terminal → Nueva terminal**, con el perfil **PowerShell**. Si ya clonaste la rama y quieres actualizarla, comprueba el nombre con `git branch --show-current` y ejecuta `git pull --ff-only` desde esa carpeta.

### 3. Crea el entorno virtual e instala las dependencias

Ejecuta este bloque una vez desde la raíz del proyecto. Si ya tienes una `.venv` válida para esta copia, empieza por la línea de instalación.

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e ".[web,dev]"
.\.venv\Scripts\python.exe -m pip check
.\.venv\Scripts\python.exe -c "import sys, numpy, scipy, pandas, matplotlib, SALib, openpyxl, streamlit; print(sys.executable)"
```

El comando instala el paquete local `pbr-sim`, **NumPy**, **SciPy**, **Pandas**, **Matplotlib**, **SALib**, **openpyxl**, **Streamlit** y **pytest**. Sus versiones permitidas se definen en [`pyproject.toml`](pyproject.toml). `pip check` debe terminar sin dependencias rotas y la última línea debe mostrar la ruta de `.venv\Scripts\python.exe`.

Si `py` no está disponible pero `python --version` muestra una instalación de Python 3.12, crea el entorno con `python -m venv .venv` y sigue con las mismas líneas de instalación y verificación.

### 4. Selecciona el Python del proyecto en VS Code

Presiona `Ctrl+Shift+P`, ejecuta **Python: Select Interpreter** y elige el intérprete de `.venv`. Si no aparece, usa **Enter interpreter path** y selecciona `.venv\Scripts\python.exe`. Así VS Code ejecutará y depurará con las librerías del proyecto. [Guía de Python en VS Code](https://code.visualstudio.com/docs/python/python-tutorial#create-a-virtual-environment).

Si quieres usar el comando `python` sin escribir la ruta completa en PowerShell, activa el entorno en esa terminal.

```powershell
.\.venv\Scripts\Activate.ps1
python --version
```

Si PowerShell bloquea `Activate.ps1`, ejecuta el intérprete directamente con `.\.venv\Scripts\python.exe`. Para salir de un entorno activado, ejecuta `deactivate`.

### 5. Ejecuta la aplicación que quieras revisar

Para abrir la aplicación web con el reactor 2D/3D, Sobol, optimización y Excel, arranca el servidor desde la raíz.

```powershell
.\.venv\Scripts\python.exe -m scripts.serve_web
```

Deja la terminal abierta y visita [el simulador web local](http://127.0.0.1:8502/#simulador). Puedes probar **Ampliar simulación**, **Analizar ajustes actuales** y **Descargar Excel de la simulación**. El acceso directo `abrir_web_demo.bat` usa [el puerto 8080](http://127.0.0.1:8080/#simulador). Si el puerto 8502 está ocupado, ejecuta `.\.venv\Scripts\python.exe -m scripts.serve_web --port 8503` y abre [el simulador en el puerto 8503](http://127.0.0.1:8503/#simulador).

Para abrir el dashboard en Streamlit, ejecuta este comando en una terminal.

```powershell
.\.venv\Scripts\python.exe -m streamlit run app\dashboard.py --server.address 127.0.0.1
```

Visita [el dashboard local](http://127.0.0.1:8501/). Para detener cualquiera de los servidores, presiona `Ctrl+C` en su terminal.

### 6. Ejecuta las pruebas y genera los resultados

```powershell
.\.venv\Scripts\python.exe -m pytest -v
.\.venv\Scripts\python.exe scripts\run_all.py
```

Las pruebas comprueban el modelo, los balances y el Excel. `run_all.py` regenera los escenarios, Sobol y optimización. Guarda las figuras en `outputs/figures/` y las tablas y el libro `resultados_fotobiorreactor.xlsx` en `outputs/tables/`. Si Excel tiene abierto el libro de resultados, ciérralo antes de regenerarlo.

Para ejecutar también las pruebas del motor JavaScript, instala [Node.js 22 para Windows](https://nodejs.org/en/download) y abre una terminal nueva.

```powershell
node --version
node --test tests/test_web_model.cjs
```

### 7. Abre el notebook en VS Code (opcional)

Con la extensión Jupyter instalada y el entorno del paso 3 listo, agrega el kernel.

```powershell
.\.venv\Scripts\python.exe -m pip install ipykernel
.\.venv\Scripts\python.exe -m ipykernel install --sys-prefix --name pbr-sim --display-name "Python (Fotobiorreactor UNAJ)"
```

Abre [`notebooks/fotobiorreactor_colab.ipynb`](notebooks/fotobiorreactor_colab.ipynb), pulsa **Select Kernel** y selecciona **Python (Fotobiorreactor UNAJ)** o el entorno `.venv` del proyecto. Para el trabajo local puedes saltar la celda inicial de instalación de Colab, porque el paso 3 ya instaló las dependencias en el entorno correcto.

## Aplicación web local en Linux o macOS

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -e '.[web,dev]'
python -m scripts.serve_web
```

Abre [la aplicación local](http://127.0.0.1:8502/#simulador). El servidor escucha en `127.0.0.1`. La interfaz carga KaTeX, uPlot y Plotly desde un CDN y requiere conexión a internet para esas funciones. El recálculo dinámico y la descarga de Excel de esta rama usan las rutas Python `/api/analysis` y `/api/excel`.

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

## Despliegue gratuito en la web (Streamlit Community Cloud)

El repositorio incluye `.python-version` (`3.11`), `.streamlit/config.toml` y `requirements.txt` con `-e .` para despliegue directo:

1. Sube tus cambios a GitHub (`main`).
2. Entra a [share.streamlit.io](https://share.streamlit.io) e inicia sesión con GitHub.
3. Crea una nueva app seleccionando el repositorio `lazarinos/fotobiorreactor-co2-unaj`, rama `main` y archivo principal `app/dashboard.py`.
4. Pulsa **Deploy**. El dashboard expondrá el simulador interactivo cacheado junto con las pestañas precalculadas de **Escenarios**, **Sensibilidad Sobol**, **Optimización (DE)** y **Descargas**.

## Colaboración, multi-agente y flujo hacia `main`

Para trabajar en equipo (humanos o varios agentes de IA en paralelo) sin pisarse cambios ni romper `main`:

- Lee [AGENTS.md](AGENTS.md) para las reglas de coordinación multi-agente, propiedad de módulos, integración secuencial hacia `main` y prevención de sobrescrituras (*regla anti-Pantera Rosa*).
- Lee [CONTRIBUTING.md](CONTRIBUTING.md) para el flujo de ramas, `rebase` preventivo y verificación obligatoria con `pytest`.
