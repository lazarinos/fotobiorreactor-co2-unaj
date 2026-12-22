/**
 * Controlador principal de la Web App (SoC: gestión de estado, eventos UI y tablas).
 * Delegación limpia a PBRModel, PBRReactorSVG, PBREquations y PBRCharts.
 */

(() => {
  const { SPECIES, simulateRK4, estimateKlaFromVvm, superficialGasVelocityCmS } = window.PBRModel;

  // Estado único de la aplicación (SSOT)
  const state = {
    activeSpecies: "chlorella",
    durationDays: 5,
    T: 26.0,
    pH: 7.5,
    I: 120,
    vvm: 0.20,
    autoKla: true,
    kLa: 32.1,
    co2ppm: 425,
    pressureAtm: 0.62, // Juliaca (3 826 m) por defecto
    CT0_mmol: 0.20,
    normalizedMode: false,
    playing: true,
    timeIdx: 0,
    reactorView: "3d",
  };

  let simChl = null;
  let simArt = null;
  let simulationInputs = null;
  let comparisonRows = [];
  let verificationSheets = [];
  let comparisonReferenceDays = null;
  let comparisonReferenceRows = [];
  let mainReactor = null;
  let expandedReactor = null;
  let heroReactor = null;
  let microscope = null;
  let lastPlayTs = performance.now();
  let lastHeroTs = performance.now();
  let resizeTimer = null;
  let appRafId = null;

  const $ = (id) => document.getElementById(id);

  function normalizeControl(value, input, fallback) {
    if (!Number.isFinite(value)) return fallback;
    const min = Number(input.min);
    const max = Number(input.max);
    const step = Number(input.step);
    const snapped = min + Math.round((value - min) / step) * step;
    return Math.max(min, Math.min(max, Number(snapped.toFixed(6))));
  }

  function getActiveSim() {
    return state.activeSpecies === "chlorella" ? simChl : simArt;
  }

  function mountReactorViews() {
    const is3d = state.reactorView === "3d";
    const mainStage = $("reactor-main-stage");
    const expandedStage = $("reactor-expanded-stage");
    mainReactor?.destroy();
    expandedReactor?.destroy();
    mainStage.dataset.reactorMode = state.reactorView;
    expandedStage.dataset.reactorMode = state.reactorView;

    if (is3d) {
      mainReactor = window.PBRReactor3D.createReactor(mainStage);
      expandedReactor = window.PBRReactor3D.createReactor(expandedStage, {
        minHeight: 250,
        maxHeight: 330,
        heightScale: 0.85,
      });
    } else {
      mainReactor = window.PBRReactorSVG.createReactor(mainStage, { compact: true });
      expandedReactor = window.PBRReactorSVG.createReactor(expandedStage, { compact: true, annotations: true });
    }
    expandedReactor.focusComponent($("expanded-component").value);
    $("expanded-3d-hint").hidden = !is3d;
    document.querySelectorAll("[data-reactor-view]").forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.reactorView === state.reactorView));
    });
  }

  function recomputeAll() {
    const kLaArg = state.autoKla ? null : state.kLa;
    const ct0Chl = state.normalizedMode
      ? 0.0010
      : state.activeSpecies === "chlorella"
        ? state.CT0_mmol / 1000.0
        : SPECIES.chlorella.CT0_default;
    const ct0Art = state.normalizedMode
      ? 0.0010
      : state.activeSpecies === "arthrospira"
        ? state.CT0_mmol / 1000.0
        : SPECIES.arthrospira.CT0_default;

    const chlInput = {
      temperature_C: state.activeSpecies === "chlorella" ? state.T : SPECIES.chlorella.T_opt,
      irradiance_umol: state.I,
      pH: state.activeSpecies === "chlorella" ? state.pH : SPECIES.chlorella.pH_opt,
      vvm: state.vvm,
      kLa_h: kLaArg,
      co2_ppm: state.co2ppm,
      pressure_atm: state.pressureAtm,
      duration_days: state.durationDays,
      CT0_override: ct0Chl,
    };

    const artInput = {
      temperature_C: state.activeSpecies === "arthrospira" ? state.T : SPECIES.arthrospira.T_opt,
      irradiance_umol: state.I,
      pH: state.activeSpecies === "arthrospira" ? state.pH : SPECIES.arthrospira.pH_opt,
      vvm: state.vvm,
      kLa_h: kLaArg,
      co2_ppm: state.co2ppm,
      pressure_atm: state.pressureAtm,
      duration_days: state.durationDays,
      CT0_override: ct0Art,
    };
    simulationInputs = { chlorella: chlInput, arthrospira: artInput };
    simChl = simulateRK4("chlorella", chlInput);
    simArt = simulateRK4("arthrospira", artInput);

    if (state.autoKla) {
      state.kLa = estimateKlaFromVvm(state.vvm);
    }
    const klaSlider = $("slider-kla");
    klaSlider.max = String(Math.max(Number($("num-kla").max), state.kLa));
    klaSlider.step = state.autoKla ? "any" : $("num-kla").step;
    klaSlider.value = String(state.kLa);

    const maxIdx = Math.max(0, simChl.series.X.length - 1);
    if (state.timeIdx > maxIdx) state.timeIdx = maxIdx;
    $("slider-time").max = String(maxIdx);
    $("slider-time").value = String(state.timeIdx);
    if ($("expanded-time")) $("expanded-time").max = String(maxIdx);

    syncControlReadouts();
    window.PBRCharts.renderRealtimeCurves(simChl, simArt, state.timeIdx);
    updateFrameVisuals();
    updateKPIs();
    updateComparisonTable();
    window.PBRAnalysis.updateInputs();
  }

  function syncControlReadouts() {
    const syncVal = (id, val, decimals = null) => {
      const el = $(id);
      if (!el || document.activeElement === el) return;
      el.value = decimals === null ? String(val) : Number(val).toFixed(decimals);
    };
    syncVal("num-days", state.durationDays, 0);
    syncVal("num-t", state.T, 1);
    syncVal("num-ph", state.pH, 2);
    syncVal("num-i", state.I, 0);
    syncVal("num-vvm", state.vvm, 2);
    syncVal("num-kla", state.kLa, 1);
    syncVal("num-co2", state.co2ppm, 0);
    syncVal("num-patm", state.pressureAtm, 2);
    syncVal("num-ct0", state.CT0_mmol, 2);
    $("slider-kla").disabled = state.autoKla;
    $("num-kla").disabled = state.autoKla;
    if ($("hint-ug")) {
      $("hint-ug").innerHTML = `${state.vvm.toFixed(2)} vvm equivale a U<sub>g</sub> = ${superficialGasVelocityCmS(state.vvm).toFixed(2)} cm/s`;
    }
  }

  function updateFrameVisuals() {
    const active = getActiveSim();
    const idx = Math.max(0, Math.min(state.timeIdx, active.series.X.length - 1));
    const curDay = active.series.t_days[idx];
    const curX = active.series.X[idx];
    const curCT = active.series.CT_mmol[idx];
    const curMu = active.series.mu[idx];
    const curFC = active.series.fC[idx];
    const c = active.constants;
    const ugCmS = superficialGasVelocityCmS(state.vvm);

    const timeLabel = `Día ${curDay.toFixed(2)} / ${state.durationDays.toFixed(2)}`;
    $("time-readout").textContent = timeLabel;
    $("slider-time").setAttribute("aria-valuetext", timeLabel);
    if ($("telem-caption")) {
      const spShort = state.activeSpecies === "chlorella" ? "Chlorella" : "Arthrospira";
      $("telem-caption").textContent = `Estado actual · ${spShort} (t = ${curDay.toFixed(1)} d)`;
    }
    $("telem-x").innerHTML = `${curX.toFixed(3)} <small class="telem-unit">g/L</small>`;
    $("telem-ct").innerHTML = `${curCT.toFixed(3)} <small class="telem-unit">mmol/L</small>`;
    $("telem-mu").innerHTML = `${curMu.toFixed(4)} <small class="telem-unit">h⁻¹</small>`;
    $("telem-ug").innerHTML = `${ugCmS.toFixed(2)} <small class="telem-unit">cm/s</small>`;

    if (mainReactor) {
      const reactorState = {
        speciesKey: state.activeSpecies,
        biomass: curX,
        vvm: state.vvm,
        irradiance: state.I,
        kLa: c.kLa,
        co2ppm: state.co2ppm,
        pressureAtm: state.pressureAtm,
        fT: c.fT,
        fpH: c.fpH,
      };
      mainReactor.update(reactorState);
      if (expandedReactor) expandedReactor.update(reactorState);
    }
    const expandedSpecies = $("expanded-species");
    if (expandedSpecies) expandedSpecies.textContent = getActiveSim().species.name;
    if ($("expanded-x")) $("expanded-x").textContent = `${curX.toFixed(3)} g/L`;
    if ($("expanded-ct")) $("expanded-ct").textContent = `${curCT.toFixed(3)} mmol/L`;
    if ($("expanded-mu")) $("expanded-mu").textContent = `${curMu.toFixed(4)} h⁻¹`;
    if ($("expanded-vvm")) $("expanded-vvm").textContent = `${state.vvm.toFixed(2)} vvm`;
    if ($("expanded-time")) {
      $("expanded-time").value = String(state.timeIdx);
      $("expanded-time").setAttribute("aria-valuetext", timeLabel);
    }
    if ($("expanded-time-readout")) $("expanded-time-readout").textContent = timeLabel;
    if (microscope) {
      microscope.update({
        speciesKey: state.activeSpecies,
        biomass: curX,
        vvm: state.vvm,
        fI: c.fI,
        fC: curFC,
        fT: c.fT,
        fpH: c.fpH,
      });
    }

    // Actualizar barras de factores limitantes y estado de la microalga
    const setFactor = (key, val) => {
      const pct = Math.round(Math.max(0, Math.min(1, val)) * 100);
      if ($(`f-val-${key}`)) $(`f-val-${key}`).textContent = val.toFixed(2);
      if ($(`f-bar-${key}`)) $(`f-bar-${key}`).style.width = `${pct}%`;
    };
    setFactor("i", c.fI);
    setFactor("c", curFC);
    setFactor("t", c.fT);
    setFactor("ph", c.fpH);

    if ($("bio-species-title")) {
      $("bio-species-title").textContent = `${active.species.name} — estado del cultivo`;
    }
    if ($("bio-status-text")) {
      const vigor = c.fT * c.fpH;
      const morph =
        state.activeSpecies === "chlorella"
          ? "Células esféricas con cloroplasto en copa"
          : "Filamentos helicoidales (tricomas)";
      const cond = vigor >= 0.8 ? "vigor óptimo" : vigor >= 0.5 ? "estrés moderado" : "estrés severo";
      $("bio-status-text").textContent = `${morph} · ${cond} (fT·fpH = ${vigor.toFixed(2)})`;
    }
    if ($("bio-regime-pill")) {
      const regime =
        ugCmS < 0.48 ? "sub-crítico (Ug < 0.48 cm/s)" : ugCmS <= 3.0 ? "burbujeo homogéneo" : "transición / heterogéneo";
      $("bio-regime-pill").textContent = `Régimen: ${regime}`;
    }
    if ($("bio-limiting-note")) {
      const pairs = [
        ["luz (fI)", c.fI],
        ["carbono (fC)", curFC],
        ["temperatura (fT)", c.fT],
        ["pH (fpH)", c.fpH],
      ];
      pairs.sort((a, b) => a[1] - b[1]);
      const [limName, limVal] = pairs[0];
      $("bio-limiting-note").textContent =
        `Factor limitante actual: ${limName} = ${limVal.toFixed(2)} (el factor más bajo restringe la tasa de crecimiento μ).`;
    }

    window.PBREquations.updateFrame(active, idx);
    window.PBRCharts.updateCursorIndex(idx);
  }

  function updateKPIs() {
    const s = getActiveSim().summary;
    const sp = getActiveSim().species;
    $("kpi-species-tag").textContent = sp.name;
    $("kpi-px").textContent = `${s.productivity.toFixed(4)} g/(L·d)`;
    $("kpi-xf").textContent = `Biomasa final: ${s.Xf.toFixed(3)} g/L`;
    $("kpi-co2").textContent = `${s.co2EqBiomass_g_L.toFixed(3)} g/L`;
    $("kpi-co2-split").textContent = `Aire: ${s.co2AtmFixed_g_L.toFixed(3)} | Inv.: ${s.co2InventoryUsed_g_L.toFixed(3)} g/L`;
    $("kpi-eta").textContent = `${s.etaCO2_pct.toFixed(1)} %`;
    $("kpi-fed").textContent = `CO₂ alimentado: ${s.co2Fed_g_L.toFixed(3)} g/L`;
    $("kpi-energy").textContent = `${s.kW_per_m3.toFixed(2)} kW/m³`;
    $("kpi-es").textContent = `Específico: ${Number.isFinite(s.specificEnergy) ? s.specificEnergy.toFixed(3) : "—"} kWh/g CO₂`;

    const warnings = [];
    if (state.durationDays > 15 || state.co2ppm > 2000 || state.T < 20 || state.T > 35 ||
        state.I < 50 || state.I > 250 || state.pH < sp.pH_bounds[0] || state.pH > sp.pH_bounds[1]) {
      warnings.push("Escenario de exploración fuera de las condiciones de referencia. Interpreta los resultados como proyecciones del modelo.");
    }
    if (s.ugCmS < 0.48 || s.ugCmS > 4.8) {
      warnings.push(
        `Régimen hidrodinámico: U_g = ${s.ugCmS.toFixed(2)} cm/s está fuera del rango de referencia de 0.48 a 4.8 cm/s.`
      );
    }
    if (s.etaCO2_pct > 30.0) {
      warnings.push(
        `Techo de captura atmosférica: la eficiencia aparente (${s.etaCO2_pct.toFixed(1)} %) supera el límite típico reportado para burbujeo (< 30 %).`
      );
    }
    const alertEl = $("sim-alert");
    if (warnings.length > 0) {
      alertEl.hidden = false;
      alertEl.textContent = warnings.join(" ");
    } else {
      alertEl.hidden = true;
    }
  }

  function referenceComparisonRows(days) {
    if (comparisonReferenceDays === days) return comparisonReferenceRows;
    const scenarios = [
      {
        label: `Adaptado al medio (Juliaca 0.62 atm, 425 ppm, ${days} d)`,
        pressure_atm: 0.62,
      },
      {
        label: `Normalizado (mismo Cᵀ⁰ = 1.0 mmol/L, Juliaca 0.62 atm, ${days} d)`,
        pressure_atm: 0.62,
        CT0_override: 0.001,
      },
      {
        label: `Referencia a nivel del mar (1.00 atm, 425 ppm, ${days} d)`,
        pressure_atm: 1.00,
      },
    ];
    comparisonReferenceRows = scenarios.map(({ label, ...overrides }) => {
      const base = { irradiance_umol: 120, vvm: 0.20, co2_ppm: 425, duration_days: days, ...overrides };
      const inputs = {
        chlorella: { ...base, temperature_C: 26, pH: 7.5 },
        arthrospira: { ...base, temperature_C: 30, pH: 9.5 },
      };
      return {
        label,
        inputs,
        c: simulateRK4("chlorella", inputs.chlorella),
        a: simulateRK4("arthrospira", inputs.arthrospira),
      };
    });
    comparisonReferenceDays = days;
    return comparisonReferenceRows;
  }

  function updateComparisonTable() {
    const tbody = $("comparison-tbody");
    if (!tbody) return;
    comparisonRows = [
      {
        label: `Simulación actual (${state.pressureAtm.toFixed(2)} atm, ${state.co2ppm} ppm, ${state.durationDays} d)`,
        inputs: simulationInputs,
        c: simChl,
        a: simArt,
        live: true,
      },
      ...referenceComparisonRows(state.durationDays),
    ];
    const formatEnergy = (value) => Number.isFinite(value) ? value.toFixed(3) : "—";

    tbody.innerHTML = comparisonRows
      .map(
        (row) => `
      <tr${row.live ? ' class="comparison-live"' : ""}>
        <td>${row.label}</td>
        <td class="mono val-chl">${row.c.summary.Xf.toFixed(4)}</td>
        <td class="mono val-art">${row.a.summary.Xf.toFixed(4)}</td>
        <td class="mono val-chl">${row.c.summary.co2EqBiomass_g_L.toFixed(4)}</td>
        <td class="mono val-art">${row.a.summary.co2EqBiomass_g_L.toFixed(4)}</td>
        <td class="mono">${row.c.summary.co2AtmFixed_g_L.toFixed(4)} / ${row.a.summary.co2AtmFixed_g_L.toFixed(4)}</td>
        <td class="mono">${formatEnergy(row.c.summary.specificEnergy)} / ${formatEnergy(row.a.summary.specificEnergy)}</td>
      </tr>`
      )
      .join("");
  }

  function analysisScenario() {
    return {
      duration_days: state.durationDays,
      pressure_atm: state.pressureAtm,
      co2_ppm: state.co2ppm,
      chlorella_ct0_mmol_L: simChl.summary.CT0 * 1000,
      arthrospira_ct0_mmol_L: simArt.summary.CT0 * 1000,
    };
  }

  function simulationSheets() {
    const xlsx = window.PBRWorkbook;
    return [
      xlsx.records("Condiciones de simulación", [simChl, simArt].map((sim) =>
        xlsx.conditions(sim, simulationInputs[sim.species.key]),
      )),
      xlsx.records("Indicadores de simulación", [simChl, simArt].map(xlsx.indicators)),
      xlsx.series("Serie Chlorella", simChl),
      xlsx.series("Serie Arthrospira", simArt),
    ];
  }

  function comparisonSheets() {
    const xlsx = window.PBRWorkbook;
    return [xlsx.records("Comparación de escenarios", comparisonRows.flatMap((row) =>
      [row.c, row.a].map((sim) => ({
        Escenario: row.label,
        ...xlsx.conditions(sim, row.inputs[sim.species.key]),
        ...xlsx.indicators(sim),
      })),
    ))];
  }

  function bindDownloads() {
    const bind = (id, filename, build) => window.PBRWorkbook.bind($(id), filename, build);
    bind("btn-excel-all", "fotobiorreactor_resultados", () => [
      ...simulationSheets(), ...comparisonSheets(), ...window.PBRAnalysis.sheets("all"), ...verificationSheets,
    ]);
    for (const id of ["btn-excel-simulation", "btn-excel-expanded", "btn-excel-sobol-simulation", "btn-excel-optimization-simulation"]) {
      bind(id, "fotobiorreactor_simulacion", simulationSheets);
    }
    bind("btn-excel-comparison", "fotobiorreactor_comparacion", comparisonSheets);
    bind("btn-excel-sobol", "fotobiorreactor_sobol", () => window.PBRAnalysis.sheets("sobol"));
    bind("btn-excel-optimization", "fotobiorreactor_optimizacion", () => window.PBRAnalysis.sheets("optimization"));
    bind("btn-excel-verification", "fotobiorreactor_verificacion", () => verificationSheets);
  }

  function runPythonVsJSValidation(pyData) {
    if (!pyData) return;
    const pyChl = pyData.reference_runs.juliaca_chlorella;
    const pyArt = pyData.reference_runs.juliaca_arthrospira;

    const jsChl = simulateRK4("chlorella", pyChl.conditions);
    const jsArt = simulateRK4("arthrospira", pyArt.conditions);

    function maxRelErrPct(arrA, arrB) {
      let maxErr = 0;
      for (let i = 0; i < arrA.length; i++) {
        const denom = Math.max(Math.abs(arrA[i]), 1e-9);
        const rel = (Math.abs(arrA[i] - arrB[i]) / denom) * 100.0;
        if (rel > maxErr) maxErr = rel;
      }
      return maxErr;
    }

    const errChl = maxRelErrPct(pyChl.X, jsChl.series.X);
    const errArt = maxRelErrPct(pyArt.X, jsArt.series.X);
    const { records } = window.PBRWorkbook;
    const verificationTable = Array.from($("verification-cases").rows, (row, index) =>
      Array.from(row.cells, (cell, col) => index === 0 || col === 0
        ? cell.textContent.trim()
        : Number.parseFloat(cell.textContent)),
    );
    verificationSheets = [
      records("Verificación de referencia", [
        [jsChl, pyChl, errChl], [jsArt, pyArt, errArt],
      ].map(([sim, py, err]) => ({
        ...window.PBRWorkbook.conditions(sim, py.conditions),
        "Discrepancia máxima de biomasa (%)": err, "Balance JS (mol/L)": sim.summary.massBalanceErr,
      }))),
      {
        name: "Series de verificación",
        rows: [
          ["Días", "Chlorella Python (g/L)", "Chlorella JS (g/L)", "Arthrospira Python (g/L)", "Arthrospira JS (g/L)"],
          ...pyChl.t_days.map((t, i) => [t, pyChl.X[i], jsChl.series.X[i], pyArt.X[i], jsArt.series.X[i]]),
        ],
      },
      { name: "Casos de verificación", rows: verificationTable },
    ];

    function fmtSci(val) {
      if (!Number.isFinite(val) || val === 0) return "0";
      const exp = Math.floor(Math.log10(Math.abs(val)));
      const mant = (val / Math.pow(10, exp)).toFixed(2);
      const supMap = { "-": "⁻", "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹" };
      const expSup = String(exp).split("").map((ch) => supMap[ch] || ch).join("");
      return `${mant} × 10${expSup}`;
    }

    $("val-err-chl").textContent = `${errChl.toFixed(4)} %`;
    $("val-err-art").textContent = `${errArt.toFixed(4)} %`;
    $("val-mb-chl").innerHTML = `${fmtSci(jsChl.summary.massBalanceErr)} <small class="kpi-unit">mol/L</small>`;
    $("val-mb-art").innerHTML = `${fmtSci(jsArt.summary.massBalanceErr)} <small class="kpi-unit">mol/L</small>`;

    window.PBRCharts.renderValidationChart(
      pyChl.t_days,
      pyChl.X,
      jsChl.series.X,
      pyArt.X,
      jsArt.series.X
    );
  }

  function setActiveToggle(btnId, pressed) {
    const el = $(btnId);
    if (!el) return;
    el.classList.toggle("btn-active", pressed);
    el.setAttribute("aria-pressed", String(pressed));
  }

  function bindEvents() {
    $("btn-sp-chl").addEventListener("click", () => {
      state.activeSpecies = "chlorella";
      state.T = SPECIES.chlorella.T_opt;
      state.pH = SPECIES.chlorella.pH_opt;
      if (!state.normalizedMode) state.CT0_mmol = SPECIES.chlorella.CT0_default * 1000;
      $("slider-t").value = state.T;
      $("slider-ph").value = state.pH;
      $("slider-ct0").value = state.CT0_mmol;
      setActiveToggle("btn-sp-chl", true);
      setActiveToggle("btn-sp-art", false);
      recomputeAll();
    });

    $("btn-sp-art").addEventListener("click", () => {
      state.activeSpecies = "arthrospira";
      state.T = SPECIES.arthrospira.T_opt;
      state.pH = SPECIES.arthrospira.pH_opt;
      if (!state.normalizedMode) state.CT0_mmol = SPECIES.arthrospira.CT0_default * 1000;
      $("slider-t").value = state.T;
      $("slider-ph").value = state.pH;
      $("slider-ct0").value = state.CT0_mmol;
      setActiveToggle("btn-sp-art", true);
      setActiveToggle("btn-sp-chl", false);
      recomputeAll();
    });

    $("btn-normalized").addEventListener("click", () => {
      state.normalizedMode = !state.normalizedMode;
      setActiveToggle("btn-normalized", state.normalizedMode);
      if (state.normalizedMode) {
        state.CT0_mmol = 1.0;
        $("slider-ct0").value = "1.0";
      } else {
        // Restaurar el CT0 base de la especie activa
        state.CT0_mmol = SPECIES[state.activeSpecies].CT0_default * 1000;
        $("slider-ct0").value = state.CT0_mmol.toFixed(2);
      }
      recomputeAll();
    });

    $("btn-juliaca").addEventListener("click", () => {
      state.pressureAtm = 0.62;
      $("slider-patm").value = "0.62";
      setActiveToggle("btn-juliaca", true);
      setActiveToggle("btn-sealevel", false);
      recomputeAll();
    });

    $("btn-sealevel").addEventListener("click", () => {
      state.pressureAtm = 1.00;
      $("slider-patm").value = "1.00";
      setActiveToggle("btn-sealevel", true);
      setActiveToggle("btn-juliaca", false);
      recomputeAll();
    });

    const durationInput = $("num-days");
    const durationSlider = $("slider-days");
    const applyDuration = (value) => {
      const days = Number.isFinite(value)
        ? Math.max(Number(durationInput.min), Math.min(Number(durationInput.max), Math.round(value)))
        : state.durationDays;
      durationInput.value = durationSlider.value = String(days);
      if (days === state.durationDays) return;
      state.durationDays = days;
      recomputeAll();
    };
    durationInput.addEventListener("change", () => applyDuration(durationInput.valueAsNumber));
    durationInput.addEventListener("keydown", (event) => {
      if (event.key !== "Enter") return;
      event.preventDefault();
      applyDuration(durationInput.valueAsNumber);
    });
    durationSlider.addEventListener("input", () => applyDuration(durationSlider.valueAsNumber));

    const controlMap = [
      ["slider-t", "num-t", "T", 1],
      ["slider-ph", "num-ph", "pH", 2],
      ["slider-i", "num-i", "I", 0],
      ["slider-vvm", "num-vvm", "vvm", 2],
      ["slider-kla", "num-kla", "kLa", 1],
      ["slider-co2", "num-co2", "co2ppm", 0],
      ["slider-patm", "num-patm", "pressureAtm", 2],
      ["slider-ct0", "num-ct0", "CT0_mmol", 2],
    ];
    for (const [sliderId, numId, prop, decimals] of controlMap) {
      const slider = $(sliderId);
      const input = $(numId);
      slider.min = input.min;
      slider.max = input.max;
      slider.step = input.step;
      slider.value = input.value;
      const applyVal = (value) => {
        const next = normalizeControl(value, input, state[prop]);
        input.value = next.toFixed(decimals);
        slider.value = String(next);
        if (next === state[prop]) return;
        state[prop] = next;
        if (prop === "CT0_mmol") {
          state.normalizedMode = false;
          setActiveToggle("btn-normalized", false);
        }
        if (prop === "pressureAtm") {
          setActiveToggle("btn-juliaca", Math.abs(state.pressureAtm - 0.62) < 0.005);
          setActiveToggle("btn-sealevel", Math.abs(state.pressureAtm - 1.00) < 0.005);
        }
        recomputeAll();
      };
      slider.addEventListener("input", () => applyVal(slider.valueAsNumber));
      input.addEventListener("change", () => applyVal(input.valueAsNumber));
      input.addEventListener("keydown", (event) => {
        if (event.key !== "Enter") return;
        event.preventDefault();
        applyVal(input.valueAsNumber);
      });
    }

    $("chk-auto-kla").addEventListener("change", (e) => {
      state.autoKla = e.target.checked;
      if (!state.autoKla) state.kLa = normalizeControl(state.kLa, $("num-kla"), 32);
      recomputeAll();
    });

    $("btn-play").addEventListener("click", () => {
      state.playing = !state.playing;
      $("btn-play").textContent = state.playing ? "Pausar" : "Reproducir";
      if ($("expanded-play")) $("expanded-play").textContent = $("btn-play").textContent;
    });

    const simulationModal = $("simulation-modal");
    document.querySelectorAll("[data-reactor-view]").forEach((button) => {
      button.addEventListener("click", () => {
        const view = button.dataset.reactorView;
        if (view === state.reactorView) return;
        state.reactorView = view;
        mountReactorViews();
        updateFrameVisuals();
      });
    });
    $("btn-open-expanded").addEventListener("click", () => {
      simulationModal.showModal();
      $("expanded-play").textContent = state.playing ? "Pausar" : "Reproducir";
      if (expandedReactor && expandedReactor.resize) expandedReactor.resize();
      window.PBRCharts.renderRealtimeCurves(simChl, simArt, state.timeIdx);
      requestAnimationFrame(() => window.PBRCharts.resizeCharts());
    });
    $("btn-close-expanded").addEventListener("click", () => simulationModal.close());
    simulationModal.addEventListener("click", (event) => {
      if (event.target === simulationModal) simulationModal.close();
    });
    $("expanded-play").addEventListener("click", () => $("btn-play").click());
    $("expanded-time").addEventListener("input", (event) => {
      $("slider-time").value = event.target.value;
      $("slider-time").dispatchEvent(new Event("input", { bubbles: true }));
    });
    const componentNotes = {
      all: "Se muestran los siete componentes de la columna.",
      glass: "Pared transparente que contiene el medio y permite observar el cultivo.",
      medium: "Líquido de cultivo; el nivel representado corresponde al 80 % útil.",
      bubbles: "Burbujas ascendentes que representan el gas y la transferencia de CO₂.",
      algae: "Microalgas suspendidas que forman la biomasa del cultivo.",
      sparger: "Difusor inferior que distribuye el gas en burbujas.",
      outlet: "Salida superior para el gas de cabeza y el oxígeno producido.",
      light: "Iluminación PAR que aporta energía para la fotosíntesis.",
    };
    $("expanded-component").addEventListener("change", (event) => {
      const component = event.target.value;
      if (expandedReactor) expandedReactor.focusComponent(component);
      $("expanded-component-note").textContent = component
        ? componentNotes[component]
        : "Elige un componente para señalarlo en la columna.";
    });

    $("btn-reset-time").addEventListener("click", () => {
      state.timeIdx = 0;
      $("slider-time").value = "0";
      updateFrameVisuals();
    });

    $("slider-time").addEventListener("input", (e) => {
      state.playing = false;
      $("btn-play").textContent = "Reproducir";
      if ($("expanded-play")) $("expanded-play").textContent = "Reproducir";
      state.timeIdx = parseInt(e.target.value, 10);
      updateFrameVisuals();
    });

    window.addEventListener("resize", () => {
      if (resizeTimer) clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        window.PBRCharts.resizeCharts();
      }, 120);
    });
  }

  function animationLoop(now) {
    if (document.hidden) {
      lastPlayTs = now;
      lastHeroTs = now;
      appRafId = requestAnimationFrame(animationLoop);
      return;
    }

    if (state.playing && simChl) {
      const dt = now - lastPlayTs;
      if (dt >= 75) {
        lastPlayTs = now;
        state.timeIdx = (state.timeIdx + 1) % simChl.series.X.length;
        $("slider-time").value = String(state.timeIdx);
        updateFrameVisuals();
      }
    }
    // Reactor decorativo de portada (~15 fps para evitar trabajo DOM innecesario)
    if (heroReactor && now - lastHeroTs >= 66) {
      lastHeroTs = now;
      const wave = 0.5 + 0.5 * Math.sin(now * 0.00055);
      heroReactor.update({
        speciesKey: wave > 0.5 ? "arthrospira" : "chlorella",
        biomass: 0.25 + wave * 0.45,
        vvm: 0.28 + wave * 0.22,
        irradiance: 140 + wave * 60,
      });
    }
    appRafId = requestAnimationFrame(animationLoop);
  }

  function init() {
    if (window.PBRShell) {
      window.PBRShell.init({
        onThemeChange: () => {
          recomputeAll();
          window.PBRAnalysis.show();
          if (window.PBR_PYTHON_DATA) {
            runPythonVsJSValidation(window.PBR_PYTHON_DATA);
          }
        },
      });
    }

    mountReactorViews();
    const heroStage = $("hero-reactor-stage");
    if (heroStage && window.PBRReactorSVG) {
      heroReactor = window.PBRReactorSVG.createReactor(heroStage, { compact: true });
      heroReactor.update({ speciesKey: "arthrospira", biomass: 0.45, vvm: 0.30, irradiance: 160 });
    }
    if ($("microscope-stage") && window.PBRMicroscope) {
      microscope = window.PBRMicroscope.createMicroscope($("microscope-stage"));
    }

    window.PBREquations.mount();
    bindEvents();
    recomputeAll();
    window.PBRAnalysis.init(analysisScenario);
    bindDownloads();
    if (window.PBR_PYTHON_DATA) {
      runPythonVsJSValidation(window.PBR_PYTHON_DATA);
    }

    // Alinear de inmediato al ancla ANTES de inicializar las superficies 3D WebGL
    if (window.PBRShell && window.location.hash) {
      window.PBRShell.alignToCurrentHash();
      document.documentElement.style.scrollBehavior = "";
    }

    if (appRafId !== null) cancelAnimationFrame(appRafId);
    appRafId = requestAnimationFrame(animationLoop);
  }

  function cleanup() {
    if (appRafId !== null) {
      cancelAnimationFrame(appRafId);
      appRafId = null;
    }
    if (resizeTimer) {
      clearTimeout(resizeTimer);
      resizeTimer = null;
    }
    if (mainReactor && mainReactor.destroy) mainReactor.destroy();
    if (expandedReactor && expandedReactor.destroy) expandedReactor.destroy();
    if (heroReactor && heroReactor.destroy) heroReactor.destroy();
    if (microscope && microscope.destroy) microscope.destroy();
    window.PBRAnalysis.destroy();
    if (window.PBRCharts && window.PBRCharts.destroy) window.PBRCharts.destroy();
  }

  window.addEventListener("DOMContentLoaded", init);
  window.addEventListener("pagehide", cleanup);
})();
