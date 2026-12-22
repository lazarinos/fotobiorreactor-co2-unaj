/**
 * Lógica de la pestaña Estudios e Importación de datos externos (CSV / JSON).
 * Procesamiento 100 % en el navegador: parser, superposición Plotly y métricas de error.
 */

(() => {
  const { simulateRK4, SPECIES } = window.PBRModel;
  const $ = (id) => document.getElementById(id);

  let importedRows = [];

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
    let sumObs = 0;
    for (let i = 0; i < n; i++) {
      const err = obsX[i] - simX[i];
      sse += err * err;
      sae += Math.abs(err);
      sape += Math.abs(err) / Math.max(Math.abs(obsX[i]), 1e-9);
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
      mape: (sape / n) * 100.0,
      r2: sst > 1e-12 ? 1.0 - sse / sst : NaN,
    };
  }

  function renderComparison() {
    if (typeof Plotly === "undefined") return;
    const pal = palette();
    const speciesKey = $("imp-species").value;
    const maxDay = importedRows.length > 0 ? Math.max(1, importedRows[importedRows.length - 1].t) : 5;

    const sim = simulateRK4(speciesKey, {
      temperature_C: parseFloat($("imp-t").value) || 26.0,
      pH: parseFloat($("imp-ph").value) || 7.5,
      irradiance_umol: parseFloat($("imp-i").value) || 120.0,
      vvm: parseFloat($("imp-vvm").value) || 0.20,
      co2_ppm: parseFloat($("imp-co2").value) || 425.0,
      pressure_atm: parseFloat($("imp-patm").value) || 0.62,
      CT0_override: (parseFloat($("imp-ct0").value) || 0.20) / 1000.0,
      duration_days: maxDay,
    });

    // Ajustar X0 si difiere en el archivo
    const x0Input = parseFloat($("imp-x0").value);
    const simT = sim.series.t_days;
    const simX = Number.isFinite(x0Input) && x0Input > 0
      ? sim.series.X.map((v) => v * (x0Input / SPECIES[speciesKey].X0))
      : sim.series.X;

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

      overlayTraces.push({
        x: obsT,
        y: obsX,
        mode: "markers",
        name: "Datos importados (observado)",
        marker: { color: pal.obs, size: 8.5, line: { width: 1, color: pal.text } },
      });

      $("err-rmse").textContent = `${m.rmse.toFixed(4)} g/L`;
      $("err-mae").textContent = `${m.mae.toFixed(4)} g/L`;
      $("err-mape").textContent = `${m.mape.toFixed(1)} %`;
      $("err-r2").textContent = Number.isFinite(m.r2) ? m.r2.toFixed(3) : "—";
      $("imp-plot-title").textContent = `RMSE = ${m.rmse.toFixed(4)} g/L · ${importedRows.length} puntos comparados`;

      Plotly.newPlot(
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
      $("err-r2").textContent = "—";
      Plotly.newPlot(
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

    Plotly.newPlot(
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
      importedRows = parseInputText($("csv-paste").value);
      $("import-status").textContent =
        importedRows.length > 0
          ? `${importedRows.length} puntos cargados correctamente.`
          : "No se encontraron filas numéricas válidas.";
      renderComparison();
    } catch (err) {
      $("import-status").textContent = `Error al leer datos: ${err.message}`;
    }
  }

  function init() {
    $("btn-theme").addEventListener("click", () => {
      const root = document.documentElement;
      const next = root.getAttribute("data-theme") === "light" ? "dark" : "light";
      root.setAttribute("data-theme", next);
      $("btn-theme").textContent = next === "light" ? "Tema oscuro" : "Tema claro";
      renderComparison();
    });

    $("btn-download-template").addEventListener("click", () => {
      const csv = "tiempo_dias,X_g_L\n0,0.10\n1,0.12\n2,0.15\n3,0.19\n4,0.23\n5,0.27\n";
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "plantilla_estudio_pbr.csv";
      a.click();
      URL.revokeObjectURL(url);
    });

    $("btn-load-example").addEventListener("click", () => {
      $("csv-paste").value =
        "tiempo_dias,X_g_L\n0,0.100\n1,0.118\n2,0.141\n3,0.168\n4,0.198\n5,0.232\n";
      $("import-status").textContent = "Formato de ejemplo cargado (datos ilustrativos para probar el parser).";
      handleParse();
    });

    $("btn-parse-compare").addEventListener("click", handleParse);

    $("file-input").addEventListener("change", (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        $("csv-paste").value = String(reader.result || "");
        handleParse();
      };
      reader.readAsText(file, "utf-8");
    });

    const dz = $("dropzone");
    dz.addEventListener("dragover", (e) => {
      e.preventDefault();
      dz.classList.add("is-dragover");
    });
    dz.addEventListener("dragleave", () => dz.classList.remove("is-dragover"));
    dz.addEventListener("drop", (e) => {
      e.preventDefault();
      dz.classList.remove("is-dragover");
      const file = e.dataTransfer?.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        $("csv-paste").value = String(reader.result || "");
        handleParse();
      };
      reader.readAsText(file, "utf-8");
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
    }

    renderComparison();
  }

  window.addEventListener("DOMContentLoaded", init);
})();
