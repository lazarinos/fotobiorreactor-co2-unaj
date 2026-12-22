/**
 * Módulo de visualización científica (SoC):
 * - uPlot para las 4 curvas sincronizadas en tiempo real (X, CT, Matm, μ) con cursor común.
 * - Plotly.js para barras de sensibilidad de Sobol (S1/ST) y superficies 3D (T × pH).
 */

window.PBRCharts = (() => {
  const uplotInstances = {};
  const plotlyReadouts = new Map();
  const formatCoordinate = new Intl.NumberFormat("es", { maximumSignificantDigits: 6 }).format;
  let syncGroup = null;
  let activeTimeIdx = 0;

  function themePalette() {
    const isLight = document.documentElement.getAttribute("data-theme") === "light";
    return {
      text: isLight ? "#10262B" : "#E8F1F2",
      muted: isLight ? "#3F5D64" : "#A6C1C6",
      grid: isLight ? "rgba(16, 38, 43, 0.12)" : "rgba(166, 193, 198, 0.14)",
      paper: "rgba(0,0,0,0)",
      chl: isLight ? "#3F6C12" : "#8BC34A",
      art: isLight ? "#0E7490" : "#26A6C9",
      carbon: isLight ? "#855200" : "#F2B134",
      atm: isLight ? "#B83A14" : "#FF7A52",
    };
  }

  function makeCursorLinePlugin() {
    return {
      hooks: {
        draw: [
          (u) => {
            const xVal = u.data[0][activeTimeIdx];
            if (xVal == null) return;
            const cx = u.valToPos(xVal, "x", true);
            const { top, height } = u.bbox;
            const ctx = u.ctx;
            ctx.save();
            ctx.strokeStyle = "#FFB4A2";
            ctx.lineWidth = 1.5;
            ctx.setLineDash([4, 3]);
            ctx.beginPath();
            ctx.moveTo(cx, top);
            ctx.lineTo(cx, top + height);
            ctx.stroke();
            ctx.restore();
          },
        ],
      },
    };
  }

  function makePointReadout(yLabel) {
    const marker = document.createElement("span");
    marker.className = "chart-point-marker";
    marker.hidden = true;
    const tooltip = document.createElement("div");
    tooltip.className = "chart-point-tooltip";
    tooltip.hidden = true;
    const name = document.createElement("strong");
    const coordinates = document.createElement("span");
    const instruction = document.createElement("small");
    instruction.textContent = "Clic en el punto para liberar";
    tooltip.append(name, coordinates, instruction);
    const announcement = document.createElement("output");
    announcement.className = "chart-point-announcement";

    let hovered = null;
    let pinned = null;

    function show(u) {
      const point = pinned ?? hovered;
      marker.hidden = tooltip.hidden = point === null;
      if (!point) return;

      const { index, series } = point;
      const x = u.data[0][index];
      const y = u.data[series][index];
      const left = u.over.offsetLeft + u.valToPos(x, "x");
      const top = u.over.offsetTop + u.valToPos(y, u.series[series].scale);
      marker.style.left = `${left}px`;
      marker.style.top = `${top}px`;
      marker.style.backgroundColor = u.series[series].stroke(u, series);
      name.textContent = u.series[series].label;
      coordinates.textContent = `Día ${formatCoordinate(x)} · ${formatCoordinate(y)} ${yLabel}`;
      instruction.hidden = pinned === null;

      const boxWidth = tooltip.offsetWidth;
      const boxHeight = tooltip.offsetHeight;
      const boxX = left + boxWidth + 16 <= u.root.clientWidth ? left + 12 : left - boxWidth - 12;
      const boxY = top >= boxHeight + 12 ? top - boxHeight - 8 : top + 8;
      tooltip.style.left = `${Math.max(4, boxX)}px`;
      tooltip.style.top = `${Math.max(4, Math.min(boxY, u.root.clientHeight - boxHeight - 4))}px`;
    }

    function pick(u, event) {
      const rect = u.over.getBoundingClientRect();
      const index = u.posToIdx(event.clientX - rect.left);
      const mouseY = event.clientY - rect.top;
      let closest = null;
      let distance = Infinity;
      for (let series = 1; series < u.series.length; series++) {
        const y = u.data[series][index];
        if (!u.series[series].show || !Number.isFinite(y)) continue;
        const offset = Math.abs(u.valToPos(y, u.series[series].scale) - mouseY);
        if (offset < distance) {
          distance = offset;
          closest = { index, series };
        }
      }
      return closest;
    }

    return {
      hooks: {
        ready: [(u) => {
          u.root.append(marker, tooltip, announcement);
          u.over.classList.add("chart-point-target");
          u.over.addEventListener("pointermove", (event) => {
            if (pinned) return;
            hovered = pick(u, event);
            show(u);
          });
          u.over.addEventListener("pointerleave", () => {
            hovered = null;
            if (!pinned) show(u);
          });
          u.over.addEventListener("click", (event) => {
            hovered = pick(u, event);
            const samePoint = pinned && hovered &&
              pinned.series === hovered.series && pinned.index === hovered.index;
            pinned = samePoint ? null : hovered;
            show(u);
            announcement.value = pinned ? `${name.textContent} ${coordinates.textContent}` : "";
          });
        }],
        setSize: [show],
      },
    };
  }

  function buildUPlot(containerId, yLabel, seriesDefs, data) {
    const container = document.getElementById(containerId);
    if (!container || typeof uPlot === "undefined") return null;
    if (uplotInstances[containerId]) {
      try {
        uplotInstances[containerId].destroy();
      } catch (_err) {
        // Ignorar errores de instancias previas
      }
    }
    container.innerHTML = "";
    const pal = themePalette();
    const expanded = Boolean(container.closest(".expanded-chart-card"));
    const width = Math.max(180, container.clientWidth || 300);
    const height = expanded
      ? Math.max(100, container.clientHeight || 150)
      : 195;

    if (!syncGroup && uPlot.sync) {
      syncGroup = uPlot.sync("pbr-sim-sync");
    }

    const opts = {
      width,
      height,
      padding: expanded ? [5, 7, 0, 0] : [10, 12, 0, 0],
      plugins: [makeCursorLinePlugin(), makePointReadout(yLabel)],
      cursor: {
        sync: syncGroup ? { key: syncGroup.key } : undefined,
        drag: { x: false, y: false },
      },
      legend: { show: false },
      scales: {
        x: { time: false },
      },
      axes: [
        {
          stroke: pal.muted,
          grid: { stroke: pal.grid, width: 1 },
          ticks: { stroke: pal.grid },
          label: "Días",
          labelSize: expanded ? 12 : 16,
          size: expanded ? 21 : 28,
          splits: (_u, _axisIdx, min, max) => {
            const span = max - min;
            const step = span <= 7 ? 1 : span <= 15 ? 2 : span <= 35 ? 5 : 10;
            const out = [];
            for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) {
              out.push(Math.round(v * 100) / 100);
            }
            if (out[out.length - 1] < Math.floor(max)) out.push(Math.round(max));
            return out;
          },
          values: (_u, vals) => vals.map((v) => String(Math.round(v))),
        },
        {
          stroke: pal.muted,
          grid: { stroke: pal.grid, width: 1 },
          ticks: { stroke: pal.grid },
          label: yLabel,
          labelSize: expanded ? 12 : 16,
          size: expanded ? 43 : 56,
          values: (_u, vals) => {
            if (yLabel === "h⁻¹") return vals.map((v) => v.toFixed(3));
            if (yLabel === "g/L") return vals.map((v) => v.toFixed(2));
            return vals.map((v) => (Math.abs(v) < 1 ? v.toFixed(2) : v.toFixed(1)));
          },
        },
      ],
      series: [{ label: "Días" }, ...seriesDefs],
    };

    const inst = new uPlot(opts, data, container);
    uplotInstances[containerId] = inst;
    return inst;
  }

  function updateInsightTitles(simChl, simArt) {
    const xfC = simChl.summary.Xf;
    const xfA = simArt.summary.Xf;
    const tBio = document.getElementById("title-chart-biomass");
    if (tBio) {
      if (xfA > xfC * 1.02) {
        const pct = Math.round(((xfA - xfC) / Math.max(xfC, 1e-9)) * 100);
        tBio.textContent = `Art: ${xfA.toFixed(2)} g/L (+${pct} % vs. Chl)`;
      } else if (xfC > xfA * 1.02) {
        const pct = Math.round(((xfC - xfA) / Math.max(xfA, 1e-9)) * 100);
        tBio.textContent = `Chl: ${xfC.toFixed(2)} g/L (+${pct} % vs. Art)`;
      } else {
        tBio.textContent = `Biomasa similar (~${xfC.toFixed(2)} g/L)`;
      }
    }

    const ctCf = simChl.series.CT_mmol[simChl.series.CT_mmol.length - 1];
    const ctAf = simArt.series.CT_mmol[simArt.series.CT_mmol.length - 1];
    const tCt = document.getElementById("title-chart-ct");
    if (tCt) {
      tCt.textContent = `Cₜ final: ${ctCf.toFixed(2)} (Chl) · ${ctAf.toFixed(2)} (Art)`;
    }

    const mCf = simChl.series.Matm_mmol[simChl.series.Matm_mmol.length - 1];
    const mAf = simArt.series.Matm_mmol[simArt.series.Matm_mmol.length - 1];
    const tMatm = document.getElementById("title-chart-matm");
    if (tMatm) {
      tMatm.textContent = `CO₂ transf.: ${mCf.toFixed(1)} (Chl) · ${mAf.toFixed(1)} (Art)`;
    }

    const muC0 = simChl.series.mu[0];
    const muA0 = simArt.series.mu[0];
    const tMu = document.getElementById("title-chart-mu");
    if (tMu) {
      tMu.textContent = `μ inicial: ${muC0.toFixed(4)} (Chl) · ${muA0.toFixed(4)} h⁻¹`;
    }
  }

  function renderRealtimeCurves(simChl, simArt, timeIdx) {
    activeTimeIdx = timeIdx;
    const pal = themePalette();
    const t = simChl.series.t_days;

    updateInsightTitles(simChl, simArt);

    // Paleta fija y coherente por especie en las 4 gráficas
    const dualSeries = (labelPrefix) => [
      { label: `${labelPrefix} Chlorella`, stroke: pal.chl, width: 2.2 },
      { label: `${labelPrefix} Arthrospira`, stroke: pal.art, width: 2.2, dash: [6, 4] },
    ];

    const graphDefs = [
      ["biomass", "g/L", dualSeries("X"), [t, simChl.series.X, simArt.series.X]],
      ["ct", "mmol/L", dualSeries("Cₜ"), [t, simChl.series.CT_mmol, simArt.series.CT_mmol]],
      ["matm", "mmol/L", dualSeries("Mₐₜₘ"), [t, simChl.series.Matm_mmol, simArt.series.Matm_mmol]],
      ["mu", "h⁻¹", dualSeries("μ"), [t, simChl.series.mu, simArt.series.mu]],
    ];
    for (const [key, yLabel, series, data] of graphDefs) {
      buildUPlot(`chart-${key}`, yLabel, series, data);
      if (document.getElementById("simulation-modal")?.open) {
        buildUPlot(`expanded-chart-${key}`, yLabel, series, data);
      }
    }
  }

  function resizeCharts() {
    for (const [containerId, inst] of Object.entries(uplotInstances)) {
      const container = document.getElementById(containerId);
      if (container && inst && inst.setSize) {
        const width = Math.max(180, container.clientWidth || 300);
        const height = container.closest(".expanded-chart-card")
          ? Math.max(100, container.clientHeight || 150)
          : 195;
        inst.setSize({ width, height });
      }
    }
  }

  function updateCursorIndex(timeIdx) {
    activeTimeIdx = timeIdx;
    for (const inst of Object.values(uplotInstances)) {
      if (inst && inst.redraw) inst.redraw(false);
    }
  }

  function prettySobolLabel(raw) {
    return String(raw)
      .replace("I (umol/m2·s)", "I (µmol/m²·s)")
      .replace("kLa (h^-1)", "kₗa (h⁻¹)");
  }

  function renderPlotlyWithReadout(id, traces, layout, axes) {
    const chart = document.getElementById(id);
    if (!chart) return;
    let readout = plotlyReadouts.get(id);
    if (!readout) {
      readout = document.createElement("output");
      readout.className = "plotly-point-readout";
      readout.hidden = true;
      chart.after(readout);
      plotlyReadouts.set(id, readout);
    }
    const hovertemplate = axes.map(([key, label, unit]) =>
      `${label}: %{${key}${key === "y" && unit === null ? "" : ":.6g"}}${unit ? ` ${unit}` : ""}`,
    ).join("<br>");
    const data = traces.map((trace) => ({ ...trace, hovertemplate }));
    Plotly.react(chart, data, layout, { responsive: true, displayModeBar: false }).then(() => {
      if (plotlyReadouts.get(id) !== readout || !chart.on) return;
      if (readout.onPointClick) chart.removeListener("plotly_click", readout.onPointClick);
      readout.onPointClick = ({ points }) => {
        const point = points[0];
        if (!point) return;
        const values = axes.map(([key, label, unit]) => {
          const value = point[key];
          const text = Number.isFinite(value) ? formatCoordinate(value) : value;
          return `${label} ${text}${unit ? ` ${unit}` : ""}`;
        });
        const series = point.fullData.name;
        readout.value = [series, ...values].filter(Boolean).join(" · ");
        readout.hidden = false;
      };
      chart.on("plotly_click", readout.onPointClick);
    });
  }

  function renderSobolCharts(pyData) {
    if (typeof Plotly === "undefined" || !pyData) return;
    const isLight = document.documentElement.getAttribute("data-theme") === "light";
    const pal = themePalette();

    // Orden canónico idéntico en ambas especies (de arriba a abajo en la gráfica)
    const canonicalOrder = ["T (°C)", "pH", "I (umol/m2·s)", "kLa (h^-1)", "vvm"];

    const configs = [
      {
        elId: "plot-sobol-chlorella",
        rows: pyData.sobol.chlorella,
        s1Color: pal.chl,
        stColor: isLight ? "rgba(79, 125, 27, 0.34)" : "rgba(139, 195, 74, 0.36)",
        errColor: isLight ? "#10262B" : "#E8F1F2",
        species: "Chlorella vulgaris",
      },
      {
        elId: "plot-sobol-arthrospira",
        rows: pyData.sobol.arthrospira,
        s1Color: pal.art,
        stColor: isLight ? "rgba(14, 116, 144, 0.34)" : "rgba(38, 166, 201, 0.36)",
        errColor: isLight ? "#10262B" : "#E8F1F2",
        species: "Arthrospira platensis",
      },
    ];

    for (const cfg of configs) {
      const top = cfg.rows.filter((row) => Number.isFinite(row.ST)).sort((a, b) => b.ST - a.ST)[0];
      const titleMsg = top
        ? `${cfg.species}: mayor efecto total en ${prettySobolLabel(top.variable)} (Sₜ ${top.ST.toFixed(2)})`
        : `${cfg.species}: índices indefinidos sin variación en la respuesta`;
      const titleNode = document.getElementById(`${cfg.elId}-title`);
      if (titleNode) titleNode.textContent = titleMsg;

      const byVar = new Map(cfg.rows.map((r) => [r.variable, r]));
      const ordered = canonicalOrder
        .filter((k) => byVar.has(k))
        .map((k) => byVar.get(k))
        .reverse();

      const vars = ordered.map((r) => prettySobolLabel(r.variable));
      const s1 = ordered.map((r) => r.S1);
      const s1Err = ordered.map((r) => r.S1_conf);
      const st = ordered.map((r) => r.ST);
      const stErr = ordered.map((r) => r.ST_conf);

      const hoverBg = isLight ? "#FFFFFF" : "#09181C";
      const hoverText = isLight ? "#0F172A" : "#F1F5F9";
      const traces = [
        {
          type: "bar",
          orientation: "h",
          name: "S₁ (Primer orden)",
          y: vars,
          x: s1,
          error_x: { type: "data", array: s1Err, color: cfg.errColor, thickness: 1.3 },
          marker: { color: cfg.s1Color },
          hovertemplate: "<b>%{y}</b><br>S₁ = %{x:.3f} ± %{error_x.array:.3f}<extra></extra>",
        },
        {
          type: "bar",
          orientation: "h",
          name: "Sₜ (Efecto total)",
          y: vars,
          x: st,
          error_x: { type: "data", array: stErr, color: cfg.errColor, thickness: 1.3 },
          marker: { color: cfg.stColor, line: { color: cfg.s1Color, width: 1 } },
          hovertemplate: "<b>%{y}</b><br>Sₜ = %{x:.3f} ± %{error_x.array:.3f}<extra></extra>",
        },
      ];

      const isCompact = window.innerWidth < 520;
      const layout = {
        barmode: "group",
        paper_bgcolor: pal.paper,
        plot_bgcolor: pal.paper,
        font: { color: pal.text, family: "Inter, sans-serif", size: isCompact ? 11 : 12 },
        hoverlabel: {
          bgcolor: hoverBg,
          bordercolor: cfg.s1Color,
          font: { color: hoverText, family: "JetBrains Mono, monospace", size: 12 },
          align: "left",
        },
        margin: { l: isCompact ? 102 : 122, r: isCompact ? 12 : 20, t: isCompact ? 72 : 56, b: 48 },
        xaxis: {
          title: "Índice de Sobol",
          gridcolor: pal.grid,
          zerolinecolor: pal.grid,
          range: [0, 1.05],
        },
        yaxis: { gridcolor: pal.grid, automargin: true },
        legend: {
          orientation: "h",
          x: 0,
          y: 1.05,
          xanchor: "left",
          yanchor: "bottom",
          bgcolor: "rgba(0,0,0,0)",
        },
      };

      renderPlotlyWithReadout(cfg.elId, traces, layout, [["y", "Variable", null], ["x", "Índice de Sobol", ""]]);
    }
  }

  function renderOptimizationSurfaces(pyData) {
    if (typeof Plotly === "undefined" || !pyData) return;
    const pal = themePalette();

    const specs = [
      {
        elId: "plot-surface-chlorella",
        species: "Chlorella",
        surf: pyData.surfaces.chlorella,
        colorscale: [
          [0, "#0B1F24"],
          [0.5, "#3E6B28"],
          [1, "#8BC34A"],
        ],
      },
      {
        elId: "plot-surface-arthrospira",
        species: "Arthrospira",
        surf: pyData.surfaces.arthrospira,
        colorscale: [
          [0, "#0B1F24"],
          [0.5, "#176C87"],
          [1, "#26A6C9"],
        ],
      },
    ];

    for (const s of specs) {
      const trace = {
        type: "surface",
        name: s.species,
        x: s.surf.T,
        y: s.surf.pH,
        z: s.surf.Z,
        colorscale: s.colorscale,
        colorbar: {
          title: { text: "CO₂ (g/L)", font: { color: pal.text, size: 11 } },
          tickfont: { color: pal.muted, size: 10 },
        },
      };

      const layout = {
        paper_bgcolor: pal.paper,
        plot_bgcolor: pal.paper,
        font: { color: pal.text, family: "Inter, sans-serif", size: 11 },
        margin: { l: 0, r: 0, t: 10, b: 0 },
        scene: {
          xaxis: { title: "T (°C)", gridcolor: pal.grid, backgroundcolor: pal.paper },
          yaxis: { title: "pH", gridcolor: pal.grid, backgroundcolor: pal.paper },
          zaxis: { title: "CO₂ eq. (g/L)", gridcolor: pal.grid, backgroundcolor: pal.paper },
          camera: { eye: { x: 1.55, y: 1.45, z: 1.05 } },
        },
      };

      renderPlotlyWithReadout(s.elId, [trace], layout, [["x", "Temperatura", "°C"], ["y", "pH", ""], ["z", "CO₂ eq.", "g/L"]]);
    }
  }

  function renderValidationChart(tDays, pyXChl, jsXChl, pyXArt, jsXArt) {
    if (typeof Plotly === "undefined") return;
    const pal = themePalette();

    const traces = [
      {
        x: tDays,
        y: pyXChl,
        mode: "lines",
        name: "Chlorella — SciPy BDF",
        line: { color: pal.chl, width: 2.6 },
      },
      {
        x: tDays.filter((_, i) => i % 6 === 0),
        y: jsXChl.filter((_, i) => i % 6 === 0),
        mode: "markers",
        name: "Chlorella — JS RK4",
        marker: { color: pal.chl, size: 7, symbol: "circle-open", line: { width: 1.8 } },
      },
      {
        x: tDays,
        y: pyXArt,
        mode: "lines",
        name: "Arthrospira — SciPy BDF",
        line: { color: pal.art, width: 2.6, dash: "dot" },
      },
      {
        x: tDays.filter((_, i) => i % 6 === 0),
        y: jsXArt.filter((_, i) => i % 6 === 0),
        mode: "markers",
        name: "Arthrospira — JS RK4",
        marker: { color: pal.art, size: 7, symbol: "diamond-open", line: { width: 1.8 } },
      },
    ];

    const isCompactVal = window.innerWidth < 520;
    const layout = {
      paper_bgcolor: pal.paper,
      plot_bgcolor: pal.paper,
      font: { color: pal.text, family: "Inter, sans-serif", size: isCompactVal ? 11 : 12 },
      margin: { l: isCompactVal ? 48 : 55, r: isCompactVal ? 12 : 20, t: isCompactVal ? 76 : 58, b: 48 },
      xaxis: { title: "Tiempo (días)", gridcolor: pal.grid },
      yaxis: { title: "Biomasa X (g/L)", gridcolor: pal.grid },
      legend: {
        orientation: "h",
        x: 0,
        y: 1.05,
        xanchor: "left",
        yanchor: "bottom",
        bgcolor: "rgba(0,0,0,0)",
      },
    };

    renderPlotlyWithReadout("plot-validation", traces, layout, [["x", "Tiempo", "d"], ["y", "Biomasa", "g/L"]]);
  }

  function destroy() {
    for (const [id, inst] of Object.entries(uplotInstances)) {
      try {
        if (inst && inst.destroy) inst.destroy();
      } catch (_err) {
        // Ignorar errores al destruir
      }
      delete uplotInstances[id];
    }
    syncGroup = null;
    for (const readout of plotlyReadouts.values()) readout.remove();
    plotlyReadouts.clear();
    if (typeof Plotly !== "undefined") {
      for (const id of [
        "plot-sobol-chlorella",
        "plot-sobol-arthrospira",
        "plot-surface-chlorella",
        "plot-surface-arthrospira",
        "plot-validation",
      ]) {
        const el = document.getElementById(id);
        if (el) Plotly.purge(el);
      }
    }
  }

  return {
    renderRealtimeCurves,
    resizeCharts,
    updateCursorIndex,
    renderSobolCharts,
    renderOptimizationSurfaces,
    renderValidationChart,
    destroy,
  };
})();
