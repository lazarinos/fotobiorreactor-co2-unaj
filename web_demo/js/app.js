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
  };

  let simChl = null;
  let simArt = null;
  let mainReactor = null;
  let expandedReactor = null;
  let heroReactor = null;
  let microscope = null;
  let lastPlayTs = performance.now();
  let lastHeroTs = performance.now();
  let resizeTimer = null;
  let appRafId = null;

  const $ = (id) => document.getElementById(id);

  function getActiveSim() {
    return state.activeSpecies === "chlorella" ? simChl : simArt;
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

    simChl = simulateRK4("chlorella", {
      temperature_C: state.activeSpecies === "chlorella" ? state.T : SPECIES.chlorella.T_opt,
      irradiance_umol: state.I,
      pH: state.activeSpecies === "chlorella" ? state.pH : SPECIES.chlorella.pH_opt,
      vvm: state.vvm,
      kLa_h: kLaArg,
      co2_ppm: state.co2ppm,
      pressure_atm: state.pressureAtm,
      duration_days: state.durationDays,
      CT0_override: ct0Chl,
    });

    simArt = simulateRK4("arthrospira", {
      temperature_C: state.activeSpecies === "arthrospira" ? state.T : SPECIES.arthrospira.T_opt,
      irradiance_umol: state.I,
      pH: state.activeSpecies === "arthrospira" ? state.pH : SPECIES.arthrospira.pH_opt,
      vvm: state.vvm,
      kLa_h: kLaArg,
      co2_ppm: state.co2ppm,
      pressure_atm: state.pressureAtm,
      duration_days: state.durationDays,
      CT0_override: ct0Art,
    });

    if (state.autoKla) {
      state.kLa = estimateKlaFromVvm(state.vvm);
      $("slider-kla").value = state.kLa.toFixed(1);
    }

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

    $("time-readout").textContent = `Día ${curDay.toFixed(2)} / ${state.durationDays.toFixed(2)}`;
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
    if ($("expanded-time")) $("expanded-time").value = String(state.timeIdx);
    if ($("expanded-time-readout")) $("expanded-time-readout").textContent = `Día ${curDay.toFixed(2)} / ${state.durationDays.toFixed(2)}`;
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
    if (s.ugCmS < 0.48) {
      warnings.push(
        `Régimen hidrodinámico: U_g = ${s.ugCmS.toFixed(2)} cm/s se encuentra por debajo del rango validado (0.48–4.8 cm/s) para columnas de 10 × 100 cm.`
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

  function updateComparisonTable() {
    const tbody = $("comparison-tbody");
    if (!tbody) return;
    const cases = [
      {
        label: `Adaptado al medio (Juliaca 0.62 atm, 425 ppm, ${state.durationDays} d)`,
        c: simulateRK4("chlorella", { temperature_C: 26, irradiance_umol: 120, pH: 7.5, vvm: 0.20, co2_ppm: 425, pressure_atm: 0.62, duration_days: state.durationDays }),
        a: simulateRK4("arthrospira", { temperature_C: 30, irradiance_umol: 120, pH: 9.5, vvm: 0.20, co2_ppm: 425, pressure_atm: 0.62, duration_days: state.durationDays }),
      },
      {
        label: `Normalizado (mismo Cᵀ⁰ = 1.0 mmol/L, Juliaca 0.62 atm, ${state.durationDays} d)`,
        c: simulateRK4("chlorella", { temperature_C: 26, irradiance_umol: 120, pH: 7.5, vvm: 0.20, co2_ppm: 425, pressure_atm: 0.62, CT0_override: 0.001, duration_days: state.durationDays }),
        a: simulateRK4("arthrospira", { temperature_C: 30, irradiance_umol: 120, pH: 9.5, vvm: 0.20, co2_ppm: 425, pressure_atm: 0.62, CT0_override: 0.001, duration_days: state.durationDays }),
      },
      {
        label: `Referencia a nivel del mar (1.00 atm, 425 ppm, ${state.durationDays} d)`,
        c: simulateRK4("chlorella", { temperature_C: 26, irradiance_umol: 120, pH: 7.5, vvm: 0.20, co2_ppm: 425, pressure_atm: 1.00, duration_days: state.durationDays }),
        a: simulateRK4("arthrospira", { temperature_C: 30, irradiance_umol: 120, pH: 9.5, vvm: 0.20, co2_ppm: 425, pressure_atm: 1.00, duration_days: state.durationDays }),
      },
    ];

    tbody.innerHTML = cases
      .map(
        (row) => `
      <tr>
        <td>${row.label}</td>
        <td class="mono val-chl">${row.c.summary.Xf.toFixed(4)}</td>
        <td class="mono val-art">${row.a.summary.Xf.toFixed(4)}</td>
        <td class="mono val-chl">${row.c.summary.co2EqBiomass_g_L.toFixed(4)}</td>
        <td class="mono val-art">${row.a.summary.co2EqBiomass_g_L.toFixed(4)}</td>
        <td class="mono">${row.c.summary.co2AtmFixed_g_L.toFixed(4)} / ${row.a.summary.co2AtmFixed_g_L.toFixed(4)}</td>
        <td class="mono">${row.c.summary.specificEnergy.toFixed(3)} / ${row.a.summary.specificEnergy.toFixed(3)}</td>
      </tr>`
      )
      .join("");
  }

  function populateOptimizationTable(pyData) {
    const tbody = $("opt-tbody");
    if (!tbody || !pyData) return;
    tbody.innerHTML = pyData.optimization
      .map(
        (o) => `
      <tr>
        <td>${o.species_name}</td>
        <td>${o.mode}</td>
        <td class="mono">${o.optimal_T_C.toFixed(2)} °C</td>
        <td class="mono">${o.optimal_I_umol.toFixed(1)}</td>
        <td class="mono">${o.optimal_pH.toFixed(2)}</td>
        <td class="mono">${o.optimal_vvm.toFixed(2)}</td>
        <td class="mono">${o.co2_eq_biomass_g_L.toFixed(4)} g/L</td>
        <td class="mono">${o.specific_energy_kWh_per_g_co2.toFixed(4)} kWh/g</td>
      </tr>`
      )
      .join("");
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
      $("slider-ph").min = "6.5";
      $("slider-ph").max = "8.5";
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
      $("slider-ph").min = "8.5";
      $("slider-ph").max = "10.5";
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

    const controlMap = [
      ["slider-days", "num-days", "durationDays", 1, 60],
      ["slider-t", "num-t", "T", 15, 42],
      ["slider-ph", "num-ph", "pH", 5.5, 11.0],
      ["slider-i", "num-i", "I", 10, 600],
      ["slider-vvm", "num-vvm", "vvm", 0.05, 3.0],
      ["slider-kla", "num-kla", "kLa", 0.5, 120],
      ["slider-co2", "num-co2", "co2ppm", 200, 50000],
      ["slider-patm", "num-patm", "pressureAtm", 0.5, 1.2],
      ["slider-ct0", "num-ct0", "CT0_mmol", 0.05, 200],
    ];
    for (const [sliderId, numId, prop, minV, maxV] of controlMap) {
      const applyVal = (raw, syncNumBack = false) => {
        const parsed = parseFloat(raw);
        if (!Number.isFinite(parsed)) return;
        const clamped = Math.max(minV, Math.min(maxV, parsed));
        state[prop] = prop === "durationDays" ? Math.round(clamped) : clamped;
        const sl = $(sliderId);
        if (sl) sl.value = String(Math.max(parseFloat(sl.min), Math.min(parseFloat(sl.max), state[prop])));
        if (syncNumBack && $(numId)) {
          $(numId).value = prop === "durationDays" || prop === "I" || prop === "co2ppm"
            ? String(state[prop])
            : state[prop].toFixed(prop === "T" || prop === "kLa" ? 1 : 2);
        }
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
      if ($(sliderId)) $(sliderId).addEventListener("input", (e) => applyVal(e.target.value, false));
      if ($(numId)) $(numId).addEventListener("change", (e) => applyVal(e.target.value, true));
    }

    $("chk-auto-kla").addEventListener("change", (e) => {
      state.autoKla = e.target.checked;
      recomputeAll();
    });

    $("btn-play").addEventListener("click", () => {
      state.playing = !state.playing;
      $("btn-play").textContent = state.playing ? "Pausar" : "Reproducir";
      if ($("expanded-play")) $("expanded-play").textContent = $("btn-play").textContent;
    });

    const simulationModal = $("simulation-modal");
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
          if (window.PBR_PYTHON_DATA) {
            window.PBRCharts.renderSobolCharts(window.PBR_PYTHON_DATA);
            window.PBRCharts.renderOptimizationSurfaces(window.PBR_PYTHON_DATA);
            runPythonVsJSValidation(window.PBR_PYTHON_DATA);
          }
        },
      });
    }

    mainReactor = window.PBRReactor3D.createReactor($("reactor-main-stage"));
    expandedReactor = window.PBRReactor3D.createReactor($("reactor-expanded-stage"));
    heroReactor = window.PBRReactorSVG.createReactor($("hero-reactor-stage"), { compact: true });
    heroReactor.update({ speciesKey: "arthrospira", biomass: 0.45, vvm: 0.30, irradiance: 160 });
    if ($("microscope-stage") && window.PBRMicroscope) {
      microscope = window.PBRMicroscope.createMicroscope($("microscope-stage"));
    }

    window.PBREquations.mount();
    bindEvents();
    recomputeAll();

    let surfacesRendered = false;
    let surfacesObserver = null;
    const renderSurfacesOnce = () => {
      if (surfacesRendered || !window.PBR_PYTHON_DATA) return;
      surfacesRendered = true;
      if (surfacesObserver) {
        surfacesObserver.disconnect();
        surfacesObserver = null;
      }
      window.PBRCharts.renderOptimizationSurfaces(window.PBR_PYTHON_DATA);
    };

    if (window.PBR_PYTHON_DATA) {
      window.PBRCharts.renderSobolCharts(window.PBR_PYTHON_DATA);
      populateOptimizationTable(window.PBR_PYTHON_DATA);
      runPythonVsJSValidation(window.PBR_PYTHON_DATA);
    }

    // Alinear de inmediato al ancla ANTES de inicializar las superficies 3D WebGL
    if (window.PBRShell && window.location.hash) {
      window.PBRShell.alignToCurrentHash();
      document.documentElement.style.scrollBehavior = "";
    }

    if (window.PBR_PYTHON_DATA) {
      if (window.location.hash === "#optimizacion") {
        // Renderizar WebGL en el siguiente frame para mostrar la sección instantáneamente
        requestAnimationFrame(() => renderSurfacesOnce());
      } else if (typeof IntersectionObserver !== "undefined" && $("optimizacion")) {
        surfacesObserver = new IntersectionObserver(
          (entries) => {
            if (entries.some((e) => e.isIntersecting)) renderSurfacesOnce();
          },
          { rootMargin: "350px 0px" }
        );
        surfacesObserver.observe($("optimizacion"));
      } else {
        setTimeout(renderSurfacesOnce, 250);
      }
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
    if (window.PBRCharts && window.PBRCharts.destroy) window.PBRCharts.destroy();
  }

  window.addEventListener("DOMContentLoaded", init);
  window.addEventListener("pagehide", cleanup);
})();
