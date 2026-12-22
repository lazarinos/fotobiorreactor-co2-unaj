# Guía de Contribución y Flujo Git hacia `main`

Gracias por contribuir a **Simulador Bio-Computacional de Fotobiorreactor de Columna de Burbujeo (UNAJ)**.

Este repositorio utiliza un flujo centrado en **`main` siempre estable y verificable**. Tanto desarrolladores humanos como agentes de IA deben seguir estas prácticas para evitar conflictos repetitivos o sobrescrituras mutuas (*síndrome de la Pantera Rosa*).

---

## 1. Reglas de oro

1. **`main` es sagrado:** Todo código en `main` debe pasar `pytest -v` y mantener consistentes los balances físico-químicos del proyecto.
2. **Una tarea = una rama:** Nunca mezcles dos features no relacionadas en el mismo commit o rama.
3. **Convención de ramas:**
   - `feat/<modulo-o-funcion>` — nuevas capacidades (ej. `feat/albedo-radiacion`)
   - `fix/<problema>` — corrección de errores (ej. `fix/balance-carbonato`)
   - `agent/<agente>-<tarea>` — trabajo ejecutado por un agente autónomo
   - `docs/<tema>` — documentación o notebooks
4. **Commits claros y atómicos:** Usa prefijos tipo Conventional Commits:
   - `feat: ...`, `fix: ...`, `test: ...`, `docs: ...`, `refactor: ...`, `chore: ...`

---

## 2. Flujo paso a paso para resolver todo en `main`

```powershell
# 1. Asegúrate de partir desde main actualizado
git checkout main
git pull origin main

# 2. Crea tu rama de trabajo
git checkout -b feat/mi-mejora

# 3. Realiza cambios pequeños, enfocados y con pruebas
# ... edita código y tests ...

# 4. Verifica pruebas unitarias localmente
.\.venv\Scripts\pytest -v

# 5. Antes de hacer PR o merge, sincroniza con lo último de main
git fetch origin
git rebase origin/main   # o: git merge origin/main

# 6. Vuelve a correr pruebas tras cualquier rebase/merge
.\.venv\Scripts\pytest -v

# 7. Sube tu rama y abre Pull Request hacia main
git push -u origin feat/mi-mejora
```

---

## 3. Cómo evitar pisarse trabajo en equipo / multi-agente

- **Divide por archivo/módulo** antes de empezar (ver tabla de propiedad en [AGENTS.md](AGENTS.md)).
- **Respeta la interfaz pública** de `src/pbr_sim/config.py` y `src/pbr_sim/reactor.py`: si cambias una firma o dataclass, actualiza todos los call sites y pruebas en la misma rama.
- **No regeneres `outputs/` en cada PR menor** salvo que tu cambio afecte explícitamente los resultados científicos, gráficos o tablas exportadas; así evitas conflictos binarios innecesarios en PNG/Excel.
- **Integración secuencial en `main`:** Cuando varios colaboradores terminan al mismo tiempo, se integra una rama primero a `main`, y las demás hacen `rebase` sobre ese nuevo `main` y vuelven a correr `pytest -v` antes de entrar.
