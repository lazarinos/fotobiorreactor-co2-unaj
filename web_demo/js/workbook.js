/** Exportación de las tablas y series que utiliza el simulador. */
window.PBRWorkbook = (() => {
  const analysisHelp =
    "Mostrando resultados precalculados (SALib + Differential Evolution). " +
    "Para recalcular en vivo usa la app Python en la nube (fotobiorreactor-unaj.streamlit.app) " +
    "o el servidor local (abrir_web_demo.bat).";
  const SHEETJS_URL = "https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js";
  let sheetJsPromise = null;

  function loadSheetJS() {
    if (window.XLSX) return Promise.resolve(window.XLSX);
    if (!sheetJsPromise) {
      sheetJsPromise = new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = SHEETJS_URL;
        script.async = true;
        script.onload = () => resolve(window.XLSX);
        script.onerror = () => {
          sheetJsPromise = null;
          reject(new Error("No se pudo cargar el generador Excel en el navegador. Revisa tu conexión."));
        };
        document.head.appendChild(script);
      });
    }
    return sheetJsPromise;
  }

  function safeSheetName(raw, used) {
    const cleaned = String(raw || "Hoja")
      .replace(/[\\/*?:[\]]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 31) || "Hoja";
    let name = cleaned;
    let n = 2;
    while (used.has(name.toLowerCase())) {
      const suffix = ` (${n++})`;
      name = cleaned.slice(0, 31 - suffix.length) + suffix;
    }
    used.add(name.toLowerCase());
    return name;
  }

  async function downloadExcelClientSide(sheets, filename) {
    const XLSX = await loadSheetJS();
    const wb = XLSX.utils.book_new();
    const used = new Set();
    for (const sheet of sheets || []) {
      const ws = XLSX.utils.aoa_to_sheet(sheet.rows || []);
      XLSX.utils.book_append_sheet(wb, ws, safeSheetName(sheet.name, used));
    }
    XLSX.writeFile(wb, `${filename}.xlsx`);
  }

  async function post(route, payload) {
    let response;
    try {
      response = await fetch(`./api/${route}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
    } catch {
      throw new Error(analysisHelp);
    }
    if (!response.ok) {
      if (response.headers.get("Content-Type")?.includes("application/json")) {
        throw new Error((await response.json()).error);
      }
      throw new Error(analysisHelp);
    }
    return response;
  }

  function records(name, entries) {
    const headers = [...new Set(entries.flatMap(Object.keys))];
    return { name, rows: [headers, ...entries.map((entry) => headers.map((header) => entry[header] ?? null))] };
  }

  function series(name, simulation, biomass = simulation.series.X) {
    const s = simulation.series;
    const columns = [s.t_days, s.t_h, biomass, s.CT_mmol, s.Matm_mmol, s.mu, s.fC, s.rtr, s.rC];
    return {
      name,
      rows: [
        ["Tiempo (días)", "Tiempo (h)", "Biomasa (g/L)", "Carbono inorgánico (mmol/L)",
          "CO₂ transferido acumulado (mmol/L)", "Crecimiento (h⁻¹)", "Factor de carbono",
          "Transferencia (mol/L/h)", "Consumo (mol/L/h)"],
        ...s.t_days.map((_, index) => columns.map((column) => column[index])),
      ],
    };
  }

  function indicators(sim) {
    const s = sim.summary;
    return {
      "Especie": sim.species.name,
      "Biomasa inicial (g/L)": s.X0,
      "Biomasa final (g/L)": s.Xf,
      "Carbono inorgánico inicial (mmol/L)": s.CT0 * 1000,
      "Carbono inorgánico final (mmol/L)": s.CTf * 1000,
      "Productividad (g/L/d)": s.productivity,
      "CO₂ equivalente en biomasa (g/L)": s.co2EqBiomass_g_L,
      "CO₂ atmosférico fijado (g/L)": s.co2AtmFixed_g_L,
      "CO₂ del inventario utilizado (g/L)": s.co2InventoryUsed_g_L,
      "CO₂ atmosférico transferido (g/L)": s.co2AtmTransferred_g_L,
      "CO₂ alimentado (g/L)": s.co2Fed_g_L,
      "Utilización de CO₂ (%)": s.etaCO2_pct,
      "Energía total (kWh)": s.totalEnergy_kWh,
      "Potencia por volumen (kW/m³)": s.kW_per_m3,
      "Energía específica (kWh/g CO₂-eq)": s.specificEnergy,
      "Error de balance (mol/L)": s.massBalanceErr,
      "Velocidad superficial del gas (cm/s)": s.ugCmS,
    };
  }

  function conditions(sim, input) {
    return {
      "Especie": sim.species.name,
      "Duración (días)": input.duration_days,
      "Temperatura (°C)": input.temperature_C,
      "pH": input.pH,
      "Irradiancia (µmol/m²/s)": input.irradiance_umol,
      "Aireación (vvm)": input.vvm,
      "kLa efectivo (h⁻¹)": sim.constants.kLa,
      "kLa acoplado a la aireación": input.kLa_h == null,
      "CO₂ de entrada (ppm)": input.co2_ppm,
      "Presión (atm)": input.pressure_atm,
      "Carbono inorgánico inicial (mmol/L)": sim.summary.CT0 * 1000,
    };
  }

  function bind(button, filename, getSheets) {
    button.addEventListener("click", async () => {
      const label = button.textContent;
      const scope = button.closest(".export-actions") || button.parentElement;
      let status = scope.querySelector(".export-status");
      if (!status) {
        status = document.createElement("span");
        status.className = "export-status control-hint";
        status.setAttribute("role", "status");
        scope.appendChild(status);
      }
      status.textContent = "";
      button.disabled = true;
      button.textContent = "Preparando Excel…";
      try {
        const sheets = getSheets();
        try {
          const response = await post("excel", { sheets });
          const url = URL.createObjectURL(await response.blob());
          const link = document.createElement("a");
          link.href = url;
          link.download = `${filename}.xlsx`;
          link.click();
          setTimeout(() => URL.revokeObjectURL(url), 1500);
        } catch {
          // Respaldo 100 % en el navegador (producción estática sin servidor Python)
          await downloadExcelClientSide(sheets, filename);
        }
        status.textContent = "Excel descargado.";
      } catch (error) {
        status.textContent = error.message;
      } finally {
        button.textContent = label;
        button.disabled = false;
      }
    });
  }

  return { post, records, series, conditions, indicators, bind };
})();
