# AGENTS.md — Reglas de Coordinación Multi-Agente y Flujo hacia `main`

Este archivo define las reglas obligatorias para cualquier agente de IA o colaborador que trabaje en `fotobiorreactor-co2-unaj`. El objetivo es **integrar todo el trabajo de forma ordenada en `main`** y evitar el **"síndrome de la Pantera Rosa"** (dos agentes pintando la misma pared uno de azul y otro de rosa encima, sobrescribiéndose cambios, rompiendo contratos entre módulos o dejando código a medias).

---

## 1. Regla Anti-Pantera Rosa (Cero sobrescrituras silenciosas)

1. **Nunca trabajes en paralelo directamente sobre `main`.**
   - Si eres un único agente haciendo una corrección puntual aprobada, verifica primero que `git status` esté limpio y actualizado con `origin/main`.
   - Si hay **2 o más agentes/tareas simultáneas**, cada agente DEBE trabajar en su propia rama (`agent/<agente>-<tema>` o `feat/<tema>`) y, de preferencia, en un `git worktree` separado.
2. **Prohibido pisar archivos fuera de tu alcance asignado.**
   - Antes de editar, declara qué archivos te pertenecen en la tarea.
   - Si necesitas cambiar un archivo compartido (`src/pbr_sim/config.py`, `pyproject.toml`, `README.md`, `requirements.txt`), **no lo reescribas por tu cuenta**: coordínalo con el integrador o haz un cambio mínimo, aditivo y retrocompatible.
3. **Nunca uses fuerza bruta para "ganar" un conflicto.**
   - Prohibido `git push --force` en `main`.
   - Prohibido resolver conflictos con `git checkout --ours` / `--theirs` a ciegas; siempre lee ambas versiones y conserva la lógica válida de ambos agentes.
4. **No dejes trabajo huérfano ni medio pintado.**
   - Cada rama debe dejar el código compilando, tipado/limpio y con `pytest -v` pasando antes de pedir integración a `main`.

---

## 2. Fronteras de módulos (Mapa de propiedad sugerido)

Para evitar que dos agentes editen el mismo archivo al mismo tiempo, divide las tareas por dominio:

| Dominio / Módulo | Responsabilidad | Archivos principales |
| :--- | :--- | :--- |
| **Núcleo físico-químico** | Equilibrio carbonato, Henry, kLa, cinética y EDOs | `src/pbr_sim/chemistry.py`, `src/pbr_sim/kinetics.py`, `src/pbr_sim/reactor.py`, `src/pbr_sim/energy.py` |
| **Escenarios, Sobol y optimización** | Corridas comparativas, sensibilidad y DE | `src/pbr_sim/scenarios.py`, `src/pbr_sim/sensitivity.py`, `src/pbr_sim/optimization.py` |
| **Visualización y pipeline** | Gráficos 300 DPI y exportación tabular | `src/pbr_sim/plotting.py`, `scripts/run_all.py` |
| **Interfaz y notebooks** | Dashboard Streamlit y notebook Colab | `app/dashboard.py`, `notebooks/fotobiorreactor_colab.ipynb` |
| **Pruebas y verificación** | Verificación física y balances | `tests/test_physics.py` (o nuevos `tests/test_*.py` por módulo) |
| **Contratos compartidos (solo integrador / cambios mínimos)** | Constantes globales, dependencias, docs | `src/pbr_sim/config.py`, `pyproject.toml`, `requirements.txt`, `README.md` |

> **Tip práctico:** Para nuevas pruebas, prefiere crear archivos específicos (`tests/test_scenarios.py`, `tests/test_kinetics.py`) en lugar de que todos los agentes editen `tests/test_physics.py` a la vez.

---

## 3. Cómo juntar el trabajo de varios agentes y resolver todo en `main`

Sigue este protocolo en orden estricto cada vez que vayas a integrar trabajo a `main`:

### Paso 1: Preparar la rama del agente
```powershell
git fetch origin
git checkout -b agent/<nombre>-<tarea> origin/main
```
*(Si usas worktrees: `git worktree add ../wt-<tarea> -b agent/<nombre>-<tarea> origin/main`)*

### Paso 2: Trabajar dentro del alcance y verificar localmente
- Edita solo los archivos de tu dominio.
- Agrega o actualiza pruebas unitarias para lo que cambiaste.
- Ejecuta antes de commitear:
  ```powershell
  .\.venv\Scripts\pytest -v
  ```
- Si modificaste simulación, figuras o tablas, regenera y verifica también:
  ```powershell
  .\.venv\Scripts\python scripts\run_all.py
  ```

### Paso 3: Actualizar contra `main` antes de integrar (Rebase/Merge preventivo)
Antes de llevar tu rama a `main`, trae los últimos cambios que otros agentes ya integraron:
```powershell
git fetch origin
git rebase origin/main
```
Si aparece un conflicto:
1. Abre los archivos en conflicto y **fusiona ambos cambios** respetando los contratos de `config.py` y las firmas de funciones.
2. Vuelve a correr `.\.venv\Scripts\pytest -v` después de resolver el conflicto.

### Paso 4: Integración final a `main` (Rol Integrador)
Solo una rama entra a `main` a la vez (cola de integración):
```powershell
git checkout main
git pull --ff-only origin main
git merge --no-ff agent/<nombre>-<tarea> -m "merge: integra <resumen claro del cambio>"
.\.venv\Scripts\pytest -v
git push origin main
```
Después de integrar y verificar CI en verde:
```powershell
git branch -d agent/<nombre>-<tarea>
```

---

## 4. Checklist rápido antes de dar una tarea por terminada

- [ ] No edité archivos fuera de mi alcance sin coordinarlo.
- [ ] Sincronicé mi rama con lo último de `main` y resolví conflictos sin borrar código ajeno.
- [ ] `pytest -v` pasa al 100% después del último cambio o merge.
- [ ] No subí archivos temporales, `.venv/`, `__pycache__/`, ni secretos (`.env`).
- [ ] `git diff main...HEAD` revisado: solo contiene los cambios esperados de la tarea.
