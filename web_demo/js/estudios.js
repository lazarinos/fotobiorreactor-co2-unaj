/**
 * Lógica de la pestaña Estudios e Importación de datos externos (CSV / JSON).
 * Procesamiento 100 % en el navegador: parser, superposición Plotly y métricas de error.
 */

(() => {
  const { simulateRK4, SPECIES } = window.PBRModel;
  const $ = (id) => document.getElementById(id);

  let importedRows = [];
  let studySheets = [];

  function palette() {
    const isLight = document.documentElement.getAttribute("data-theme") === "light";
    return {
      text: isLight ? "#10262B" : "#E8F1F2",
      muted: isLight ? "#3F5D64" : "#A6C1C6",
      grid: isLight ? "rgba(16, 38, 43, 0.12)" : "rgba(166, 193, 198, 0.14)",
      chl: isLight ? "#3F6C12" : "#8BC34A",
      art: isLight ? "#0E7490" : "#26A6C9",
      obs: isLight ? "#B83A14" : "#FF7A52",
      paper: "rgba(0,0,0,0)",
    };
  }

  function parseInputText(raw) {
    const trimmed = raw.trim();
    if (!trimmed) return [];

    // Soporta JSON (array de objetos con tiempo_dias/t y X_g_L/X)
    if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
      const parsed = JSON.parse(trimmed);
      const arr = Array.isArray(parsed) ? parsed : parsed.data || [];
      return arr
        .map((r) => ({
          t: parseFloat(r.tiempo_dias ?? r.time_days ?? r.t),
          X: parseFloat(r.X_g_L ?? r.biomass_g_L ?? r.X),
        }))
        .filter((r) => Number.isFinite(r.t) && Number.isFinite(r.X))
        .sort((a, b) => a.t - b.t);
    }

    // Soporta CSV separado por coma o punto y coma
    const lines = trimmed.split(/\r?\n/).filter((l) => l.trim().length > 0);
    const rows = [];
    for (let i = 0; i < lines.length; i++) {
      const parts = lines[i].split(/[;,]/).map((s) => s.trim());
      if (parts.length < 2) continue;
      const t = parseFloat(parts[0]);
      const X = parseFloat(parts[1]);
      if (i === 0 && (!Number.isFinite(t) || !Number.isFinite(X))) continue; // encabezado
      if (Number.isFinite(t) && Number.isFinite(X)) {
        rows.push({ t, X });
      }
    }
    return rows.sort((a, b) => a.t - b.t);
  }

  function interpLinear(ts, ys, tQuery) {
    if (tQuery <= ts[0]) return ys[0];
    if (tQuery >= ts[ts.length - 1]) return ys[ys.length - 1];
    for (let i = 0; i < ts.length - 1; i++) {
      if (tQuery >= ts[i] && tQuery <= ts[i + 1]) {
        const frac = (tQuery - ts[i]) / Math.max(ts[i + 1] - ts[i], 1e-12);
        return ys[i] + frac * (ys[i + 1] - ys[i]);
      }
    }
    return ys[ys.length - 1];
  }

  function computeMetrics(obsX, simX) {
    const n = obsX.length;
    if (n === 0) return null;
    let sse = 0;
    let sae = 0;
    let sape = 0;
    let mapeDefined = true;
    let sumObs = 0;
    for (let i = 0; i < n; i++) {
      const err = obsX[i] - simX[i];
      sse += err * err;
      sae += Math.abs(err);
      if (obsX[i] > 0) sape += Math.abs(err) / obsX[i];
      else mapeDefined = false;
      sumObs += obsX[i];
    }
    const meanObs = sumObs / n;
    let sst = 0;
    for (let i = 0; i < n; i++) {
      const d = obsX[i] - meanObs;
      sst += d * d;
    }
    return {
      rmse: Math.sqrt(sse / n),
      mae: sae / n,
      mape: mapeDefined ? (sape / n) * 100.0 : null,
      r2: sst > 1e-12 ? 1.0 - sse / sst : NaN,
    };
  }

  function numOr(id, fallback) {
    const input = $(id);
    const value = Number.isFinite(input.valueAsNumber) ? input.valueAsNumber : fallback;
    const bounded = Math.max(Number(input.min), Math.min(Number(input.max), value));
    input.value = String(bounded);
    return bounded;
  }

  function renderComparison() {
    if (typeof Plotly === "undefined") {
      $("import-status").textContent = "No se pudo cargar Plotly.js (revise conexión a internet).";
      return;
    }
    const pal = palette();
    const speciesKey = $("imp-species").value;
    const maxDay = importedRows.length > 0 ? Math.min(365, Math.max(1, importedRows[importedRows.length - 1].t)) : 5;

    const conditions = {
      temperature_C: numOr("imp-t", 26.0),
      pH: numOr("imp-ph", 7.5),
      irradiance_umol: numOr("imp-i", 120.0),
      vvm: numOr("imp-vvm", 0.20),
      co2_ppm: numOr("imp-co2", 425.0),
      pressure_atm: numOr("imp-patm", 0.62),
      CT0_override: numOr("imp-ct0", 0.20) / 1000.0,
      X0_override: numOr("imp-x0", SPECIES[speciesKey].X0),
      duration_days: maxDay,
    };
    const sim = simulateRK4(speciesKey, conditions);

    const simT = sim.series.t_days;
    const simX = sim.series.X;
    const { records } = window.PBRWorkbook;
    studySheets = [
      records("Condiciones del estudio", [{
        ...window.PBRWorkbook.conditions(sim, conditions),
        "Biomasa inicial (g/L)": sim.summary.X0,
        "Modelo": "Simulación acoplada con la biomasa inicial indicada",
      }]),
      { name: "Serie de biomasa", rows: [["Días", "Biomasa simulada (g/L)"], ...simT.map((t, i) => [t, simX[i]])] },
    ];
    $("btn-excel-study").disabled = false;

    const modelColor = speciesKey === "chlorella" ? pal.chl : pal.art;
    const overlayTraces = [
      {
        x: simT,
        y: simX,
        mode: "lines",
        name: `Simulación RK4 (${SPECIES[speciesKey].name})`,
        line: { color: modelColor, width: 2.4 },
      },
    ];

    if (importedRows.length > 0) {
      const obsT = importedRows.map((r) => r.t);
      const obsX = importedRows.map((r) => r.X);
      const predX = obsT.map((t) => interpLinear(simT, simX, t));
      const residuals = obsX.map((o, i) => o - predX[i]);
      const m = computeMetrics(obsX, predX);
      studySheets.push(
        records("Métricas de error", [{
          "Puntos comparados": obsT.length, "RMSE (g/L)": m.rmse, "MAE (g/L)": m.mae, "MAPE (%)": m.mape, "R²": m.r2,
        }]),
        {
          name: "Observaciones y residuos",
          rows: [
            ["Días", "Biomasa observada (g/L)", "Biomasa interpolada (g/L)", "Residuo observado menos simulado (g/L)"],
            ...obsT.map((t, i) => [t, obsX[i], predX[i], residuals[i]]),
          ],
        },
      );

      overlayTraces.push({
        x: obsT,
        y: obsX,
        mode: "markers",
        name: "Datos importados (observado)",
        marker: { color: pal.obs, size: 8.5, line: { width: 1, color: pal.text } },
      });

      $("err-rmse").textContent = `${m.rmse.toFixed(4)} g/L`;
      $("err-mae").textContent = `${m.mae.toFixed(4)} g/L`;
      $("err-mape").textContent = m.mape === null ? "—" : `${m.mape.toFixed(1)} %`;
      $("err-mape").title = m.mape === null ? "Indefinido porque hay una observación igual a cero." : "";
      $("err-r2").textContent = Number.isFinite(m.r2) ? m.r2.toFixed(3) : "—";
      $("imp-plot-title").textContent = `RMSE = ${m.rmse.toFixed(4)} g/L · ${importedRows.length} ${importedRows.length === 1 ? "punto comparado" : "puntos comparados"}`;

      Plotly.react(
        "plot-import-residuals",
        [
          {
            x: obsT,
            y: residuals,
            mode: "markers+lines",
            name: "Residuo (Obs − Sim)",
            marker: { color: pal.obs, size: 7 },
            line: { color: pal.muted, width: 1.2, dash: "dot" },
          },
        ],
        {
          paper_bgcolor: pal.paper,
          plot_bgcolor: pal.paper,
          font: { color: pal.text, family: "Inter, sans-serif", size: 12 },
          margin: { l: 55, r: 20, t: 24, b: 48 },
          xaxis: { title: "Tiempo (días)", gridcolor: pal.grid },
          yaxis: { title: "Residuo (g/L)", gridcolor: pal.grid, zerolinecolor: pal.text },
        },
        { responsive: true, displayModeBar: false }
      );
    } else {
      $("err-rmse").textContent = "—";
      $("err-mae").textContent = "—";
      $("err-mape").textContent = "—";
      $("err-mape").removeAttribute("title");
      $("err-r2").textContent = "—";
      $("imp-plot-title").textContent = "Cargue datos para comparar con la simulación RK4";
      Plotly.react(
        "plot-import-residuals",
        [],
        {
          paper_bgcolor: pal.paper,
          plot_bgcolor: pal.paper,
          font: { color: pal.muted, family: "Inter, sans-serif", size: 12 },
          annotations: [
            {
              text: "Cargue un archivo CSV o JSON para visualizar residuos.",
              showarrow: false,
              font: { color: pal.muted, size: 13 },
            },
          ],
          xaxis: { visible: false },
          yaxis: { visible: false },
        },
        { responsive: true, displayModeBar: false }
      );
    }

    Plotly.react(
      "plot-import-overlay",
      overlayTraces,
      {
        paper_bgcolor: pal.paper,
        plot_bgcolor: pal.paper,
        font: { color: pal.text, family: "Inter, sans-serif", size: 12 },
        margin: { l: 55, r: 20, t: 44, b: 48 },
        xaxis: { title: "Tiempo (días)", gridcolor: pal.grid },
        yaxis: { title: "Biomasa X (g/L)", gridcolor: pal.grid },
        legend: { orientation: "h", x: 0, y: 1.15 },
      },
      { responsive: true, displayModeBar: false }
    );
  }

  function handleParse() {
    try {
      const parsed = parseInputText($("csv-paste").value);
      const valid = parsed.filter((r) => r.t >= 0 && r.t <= 365 && r.X >= 0);
      if (parsed.length > 0 && valid.length === 0) {
        $("import-status").textContent = "Rango inválido: el tiempo debe estar entre 0 y 365 días y X ≥ 0.";
        importedRows = [];
      } else {
        importedRows = valid;
        $("import-status").textContent =
          importedRows.length > 0
            ? `${importedRows.length} ${importedRows.length === 1 ? "punto cargado" : "puntos cargados"} correctamente.`
            : "No se encontraron filas numéricas válidas.";
      }
      renderComparison();
    } catch (err) {
      $("import-status").textContent = `Error al leer datos: ${err.message}`;
    }
  }

  function init() {
    if (window.PBRShell) {
      window.PBRShell.init({ onThemeChange: () => renderComparison() });
    }
    window.PBRWorkbook.bind($("btn-excel-study"), "fotobiorreactor_estudio", () => studySheets);

    const fileChip = $("file-chip");
    const fileChipName = $("file-chip-name");
    const fileChipSize = $("file-chip-size");
    const fileChipRemove = $("file-chip-remove");

    const formatBytes = (bytes) => {
      if (!Number.isFinite(bytes) || bytes < 1024) return `${bytes || 0} B`;
      return `${(bytes / 1024).toFixed(1)} KB`;
    };

    const showFileChip = (file) => {
      if (!fileChip || !file) return;
      fileChipName.textContent = file.name;
      fileChipSize.textContent = formatBytes(file.size);
      fileChip.hidden = false;
    };

    const clearFileChip = () => {
      if (!fileChip) return;
      fileChip.hidden = true;
      fileChipName.textContent = "";
      fileChipSize.textContent = "";
    };

    const setStatus = (msg, state = "info") => {
      const el = $("import-status");
      if (!el) return;
      el.textContent = msg;
      el.dataset.state = msg ? state : "";
    };

    $("btn-download-template").addEventListener("click", () => {
      const csv = "tiempo_dias,X_g_L\n0,0.10\n1,0.12\n2,0.15\n3,0.19\n4,0.23\n5,0.27\n";
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "plantilla_estudio_pbr.csv";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setStatus("Plantilla CSV descargada.", "ok");
    });

    $("btn-load-example").addEventListener("click", () => {
      $("csv-paste").value =
        "tiempo_dias,X_g_L\n0,0.100\n1,0.118\n2,0.141\n3,0.168\n4,0.198\n5,0.232\n";
      clearFileChip();
      setStatus("Ejemplo cargado (datos ilustrativos).", "info");
      handleParse();
    });

    $("btn-parse-compare").addEventListener("click", handleParse);

    const clearAllImport = () => {
      $("csv-paste").value = "";
      $("file-input").value = "";
      clearFileChip();
      importedRows = [];
      setStatus("Datos limpiados.", "info");
      renderComparison();
    };

    if ($("btn-clear-import")) {
      $("btn-clear-import").addEventListener("click", clearAllImport);
    }
    if (fileChipRemove) {
      fileChipRemove.addEventListener("click", clearAllImport);
    }

    const readFileIntoEditor = (file) => {
      const reader = new FileReader();
      reader.onload = () => {
        $("csv-paste").value = String(reader.result || "");
        showFileChip(file);
        setStatus(`Archivo "${file.name}" cargado.`, "ok");
        handleParse();
      };
      reader.onerror = () => {
        setStatus(`Error al leer "${file.name}".`, "error");
      };
      reader.readAsText(file, "utf-8");
    };

    $("file-input").addEventListener("change", (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      readFileIntoEditor(file);
    });

    const dz = $("dropzone");
    dz.addEventListener("dragover", (e) => {
      e.preventDefault();
      dz.classList.add("is-dragover");
    });
    dz.addEventListener("dragleave", (e) => {
      if (!dz.contains(e.relatedTarget)) dz.classList.remove("is-dragover");
    });
    dz.addEventListener("drop", (e) => {
      e.preventDefault();
      dz.classList.remove("is-dragover");
      const file = e.dataTransfer?.files?.[0];
      if (!file) return;
      readFileIntoEditor(file);
    });

    // Filtro interactivo de la tabla bibliográfica
    const filterPills = document.querySelectorAll(".filter-pill[data-filter]");
    const studyRows = document.querySelectorAll("#studies-table tbody tr");
    const countLabel = $("filter-count-label");
    filterPills.forEach((pill) => {
      pill.addEventListener("click", () => {
        const key = pill.getAttribute("data-filter");
        filterPills.forEach((p) => p.classList.toggle("is-active", p === pill));
        let shown = 0;
        studyRows.forEach((row) => {
          const match =
            key === "all" ||
            row.dataset.species === key ||
            row.dataset.status === key;
          row.hidden = !match;
          if (match) shown += 1;
        });
        if (countLabel) {
          countLabel.textContent = `Mostrando ${shown} de ${studyRows.length} estudios`;
        }
      });
    });

    for (const id of ["imp-species", "imp-t", "imp-ph", "imp-i", "imp-vvm", "imp-co2", "imp-patm", "imp-x0", "imp-ct0"]) {
      $(id).addEventListener("change", () => {
        if (id === "imp-species") {
          const sp = SPECIES[$("imp-species").value];
          $("imp-t").value = sp.T_opt;
          $("imp-ph").value = sp.pH_opt;
          $("imp-ct0").value = (sp.CT0_default * 1000).toFixed(2);
        }
        renderComparison();
      });
      if (id !== "imp-species") {
        $(id).addEventListener("keydown", (event) => {
          if (event.key !== "Enter") return;
          event.preventDefault();
          renderComparison();
        });
      }
    }

    renderComparison();
  }

  function cleanup() {
    if (typeof Plotly !== "undefined") {
      for (const id of ["plot-import-residuals", "plot-import-overlay"]) {
        const el = document.getElementById(id);
        if (el) Plotly.purge(el);
      }
    }
  }

  window.addEventListener("DOMContentLoaded", init);
  window.addEventListener("pagehide", cleanup);
})();
