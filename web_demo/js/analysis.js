/** Corridas de referencia y corridas propias para Sobol y optimización. */
window.PBRAnalysis = (() => {
  const $ = (id) => document.getElementById(id);
  const referenceScenario = {
    duration_days: 5,
    pressure_atm: 0.62,
    co2_ppm: 425,
    chlorella_ct0_mmol_L: 0.20,
    arthrospira_ct0_mmol_L: 2,
    base_samples: 256,
    surface_irradiance_umol: 180,
    surface_vvm: 0.35,
  };
  const sections = ["sobol", "optimization"];
  const runButtonIds = ["btn-simulation-run", "btn-sobol-run", "btn-optimization-run"];
  const statusIds = ["simulation-analysis-status", "sobol-status", "optimization-status"];
  let selected = null;
  let ownRun = null;
  let watchSurfaces = null;
  let surfacesVisible = false;
  let getScenario;

  const formatNumber = new Intl.NumberFormat("es", { maximumSignificantDigits: 6 }).format;
  const display = (value, decimals) => Number.isFinite(value) ? value.toFixed(decimals) : "—";

  function title(s, fixed = false) {
    const environment = `${formatNumber(s.duration_days)} días · ${formatNumber(s.pressure_atm)} atm · ${formatNumber(s.co2_ppm)} ppm CO₂`;
    if (!fixed) return environment;
    return `${environment} · Cₜ₀: ${formatNumber(s.chlorella_ct0_mmol_L)} / ${formatNumber(s.arthrospira_ct0_mmol_L)} mmol/L (Chlorella / Arthrospira)`;
  }

  function show() {
    if (!selected) return;
    const { data, scenario, kind } = selected;
    const label = kind === "reference" ? "Referencia" : "Escenario calculado";
    for (const id of sections) {
      $(`${id}-scenario`).textContent = `${label} · ${title(scenario, true)}`;
      $(`btn-${id}-reference`).disabled = kind === "reference";
    }
    $("sobol-reference-note").hidden = kind !== "reference";
    window.PBRCharts.renderSobolCharts(data);
    const tbody = $("opt-tbody");
    const rows = data.optimization.map((row) => {
      const tr = document.createElement("tr");
      const values = [
        row.species_name, row.mode, display(row.optimal_T_C, 2), display(row.optimal_I_umol, 1),
        display(row.optimal_pH, 2), display(row.optimal_vvm, 3), display(row.optimal_kLa_h, 2),
        display(row.co2_eq_biomass_g_L, 4), display(row.specific_energy_kWh_per_g_co2, 4),
      ];
      values.forEach((value, index) => {
        const cell = tr.insertCell();
        if (index >= 2) cell.className = "mono";
        cell.textContent = value;
      });
      return tr;
    });
    tbody.replaceChildren(...rows);
    if (surfacesVisible) window.PBRCharts.renderOptimizationSurfaces(data);
  }

  function showReference() {
    if (!window.PBR_PYTHON_DATA) return;
    selected = { data: window.PBR_PYTHON_DATA, scenario: referenceScenario, kind: "reference" };
    show();
  }

  function updateInputs() {
    if (!getScenario) return;
    const conditions = title(getScenario(), true);
    for (const id of sections) $(`${id}-inputs`).textContent = `Ajustes para la próxima corrida · ${conditions}`;
  }

  function setBusy(busy) {
    for (const id of runButtonIds) {
      const button = $(id);
      button.disabled = busy;
      button.textContent = busy ? "Calculando…" : "Analizar ajustes actuales";
    }
    for (const id of sections) {
      $(`btn-${id}-reference`).disabled = busy || selected?.kind !== "custom";
      $(`btn-${id}-latest`).disabled = busy || !ownRun || selected?.kind === "custom";
    }
  }

  function setStatus(text) {
    for (const id of statusIds) $(id).textContent = text;
  }

  async function calculate() {
    const scenario = getScenario();
    setBusy(true);
    setStatus(`Calculando Sobol y optimización en Python · ${title(scenario)}`);
    try {
      const response = await window.PBRWorkbook.post("analysis", scenario);
      const results = await response.json();
      ownRun = { data: results, scenario: results.scenario, kind: "custom" };
      selected = ownRun;
      show();
      $("simulation-analysis-results").hidden = false;
      setStatus("Cálculo terminado. Puedes ver o descargar los resultados.");
    } catch (error) {
      setStatus(error.message);
    } finally {
      setBusy(false);
    }
  }

  function showSurfaces() {
    surfacesVisible = true;
    watchSurfaces?.disconnect();
    if (selected) window.PBRCharts.renderOptimizationSurfaces(selected.data);
  }

  function init(snapshot) {
    getScenario = snapshot;
    for (const id of runButtonIds) $(id).addEventListener("click", calculate);
    for (const id of sections) {
      $(`btn-${id}-reference`).addEventListener("click", () => {
        showReference();
        setBusy(false);
      });
      $(`btn-${id}-latest`).addEventListener("click", () => {
        selected = ownRun;
        show();
        setBusy(false);
      });
    }
    showReference();
    setBusy(false);
    updateInputs();
    if (location.hash === "#optimizacion" || typeof IntersectionObserver === "undefined") {
      requestAnimationFrame(showSurfaces);
    } else {
      watchSurfaces = new IntersectionObserver((entries) => {
        if (entries.some((entry) => entry.isIntersecting)) showSurfaces();
      }, { rootMargin: "350px 0px" });
      watchSurfaces.observe($("optimizacion"));
    }
  }

  function sheets(mode) {
    if (!selected) return [];
    const { records } = window.PBRWorkbook;
    const { data, scenario: s, kind } = selected;
    const parameters = records("Escenario de análisis", [{
      "Origen": kind === "reference" ? "Referencia Python" : "Corrida solicitada en la web",
      "Duración (días)": s.duration_days,
      "Presión (atm)": s.pressure_atm,
      "CO₂ (ppm)": s.co2_ppm,
      "CT0 Chlorella (mmol/L)": s.chlorella_ct0_mmol_L,
      "CT0 Arthrospira (mmol/L)": s.arthrospira_ct0_mmol_L,
      "Muestras base Sobol": s.base_samples,
      "Irradiancia de las superficies (µmol/m²/s)": s.surface_irradiance_umol,
      "Aireación de las superficies (vvm)": s.surface_vvm,
    }]);
    const result = [parameters];
    if (mode !== "optimization") {
      const values = Object.values(data.sobol).flat();
      result.push(records("Sobol", values.map((row) => ({
        "Especie": row.species, "Variable": row.variable,
        "S1": row.S1, "IC 95 % S1 (semiancho)": row.S1_conf,
        "ST": row.ST, "IC 95 % ST (semiancho)": row.ST_conf,
      }))));
    }
    if (mode !== "sobol") {
      result.push(records("Optimización", data.optimization.map((row) => ({
        "Especie": row.species_name, "Modo": row.mode, "Ponderación energética": row.energy_weight,
        "Temperatura óptima (°C)": row.optimal_T_C, "Irradiancia óptima (µmol/m²/s)": row.optimal_I_umol,
        "pH óptimo": row.optimal_pH, "Aireación óptima (vvm)": row.optimal_vvm,
        "kLa óptimo (h⁻¹)": row.optimal_kLa_h, "CO₂ equivalente en biomasa (g/L)": row.co2_eq_biomass_g_L,
        "CO₂ atmosférico fijado (g/L)": row.co2_atm_fixed_g_L, "Productividad (g/L/d)": row.productivity_g_L_day,
        "Energía total (kWh)": row.total_energy_kWh, "Energía específica (kWh/g CO₂-eq)": row.specific_energy_kWh_per_g_co2,
      }))));
      const surfaceRows = Object.entries(data.surfaces).flatMap(([species, grid]) =>
        grid.pH.flatMap((pH, row) => grid.T.map((temperature, col) => [
          window.PBRModel.SPECIES[species].name, temperature, pH, grid.Z[row][col],
        ])),
      );
      result.push({ name: "Superficies 3D", rows: [["Especie", "Temperatura (°C)", "pH", "CO₂ equivalente (g/L)"], ...surfaceRows] });
    }
    return result;
  }

  return { init, show, updateInputs, sheets, destroy: () => watchSurfaces?.disconnect() };
})();
