/**
 * Motor bio-computacional en JavaScript (implementación numérica equivalente del modelo en pbr_sim).
 * Resuelve las 3 EDOs acopladas (X, CT, Matm) mediante Runge-Kutta de 4.º orden (RK4)
 * para actualización interactiva en el navegador, con un paso implícito
 * conservativo si la captación de carbono vuelve rígida la integración.
 */

window.PBRModel = (() => {
  const MOLAR_MASS_C = 12.011;
  const MOLAR_MASS_CO2 = 44.010;
  const GAS_CONSTANT_L_ATM = 0.082057;
  const WATER_DENSITY_KG_M3 = 997.0;
  const GRAVITY_M_S2 = 9.80665;
  const PA_PER_ATM = 101325.0;

  const GEOMETRY = {
    diameter_m: 0.10,
    height_m: 1.00,
    working_fraction: 0.80,
    get cross_section_m2() {
      return Math.PI * this.diameter_m * this.diameter_m / 4.0;
    },
    get geometric_volume_L() {
      return this.cross_section_m2 * this.height_m * 1000.0;
    },
    get working_volume_L() {
      return this.geometric_volume_L * this.working_fraction;
    },
    get liquid_height_m() {
      return this.height_m * this.working_fraction;
    },
    get illuminated_area_m2() {
      return Math.PI * this.diameter_m * this.liquid_height_m;
    },
  };

  const SPECIES = {
    chlorella: {
      key: "chlorella",
      name: "Chlorella vulgaris",
      color: "#8BC34A",
      mu_max: 0.035,
      kd: 0.001,
      K_I: 120.0,
      K_C: 0.00020,
      T_opt: 26.0,
      sigma_T: 3.3, // Pavlov (2025)
      pH_opt: 7.5,
      sigma_pH: 1.2,
      f_C: 0.50,
      X0: 0.10,
      CT0_default: 0.00020,
      pH_bounds: [6.5, 8.5],
    },
    arthrospira: {
      key: "arthrospira",
      name: "Arthrospira platensis",
      color: "#26A6C9",
      mu_max: 0.025,
      kd: 0.001,
      K_I: 100.0,
      K_C: 0.00100,
      T_opt: 30.0,
      sigma_T: 7.0,
      pH_opt: 9.5,
      sigma_pH: 1.0,
      f_C: 0.50,
      X0: 0.10,
      CT0_default: 0.00200,
      pH_bounds: [8.5, 10.5],
    },
  };

  function carbonatePka(T) {
    const dT = T - 25.0;
    return [6.35 - 0.0052 * dT, 10.33 - 0.0090 * dT];
  }

  function carbonateFractions(pH, T) {
    const [pka1, pka2] = carbonatePka(T);
    const t1 = Math.pow(10, pH - pka1);
    const t2 = Math.pow(10, 2.0 * pH - pka1 - pka2);
    const denom = 1.0 + t1 + t2;
    return {
      alpha0: 1.0 / denom,
      alpha1: t1 / denom,
      alpha2: t2 / denom,
    };
  }

  function henryCO2(T) {
    // Burkholder (2019) / Sander (NIST): 0.034 mol/(L*atm) a 25 C, d(ln H)/d(1/T) = 2300 K
    const TK = T + 273.15;
    return 0.034 * Math.exp(2300.0 * (1.0 / TK - 1.0 / 298.15));
  }

  function co2Equilibrium(co2MoleFrac, T, pressureAtm) {
    return henryCO2(T) * co2MoleFrac * pressureAtm;
  }

  function estimateKlaFromVvm(vvm) {
    return 120.0 * Math.pow(Math.max(vvm, 1e-4), 0.82);
  }

  function co2GasSupplyRate(vvm, co2MoleFrac, T, pressureAtm) {
    const TK = T + 273.15;
    const volGasPerLLiqH = vvm * 60.0;
    const molarAirRate = (pressureAtm * volGasPerLLiqH) / (GAS_CONSTANT_L_ATM * TK);
    return molarAirRate * co2MoleFrac;
  }

  function superficialGasVelocityCmS(vvm) {
    const q_m3_s = (vvm * GEOMETRY.working_volume_L) / (1000.0 * 60.0);
    return (q_m3_s / GEOMETRY.cross_section_m2) * 100.0;
  }

  function computeEnergy(vvm, irradiance, pressureAtm, durationH) {
    const q_m3_s = (vvm * GEOMETRY.working_volume_L) / (1000.0 * 60.0);
    const pIn = pressureAtm * PA_PER_ATM;
    const pOut = pIn + WATER_DENSITY_KG_M3 * GRAVITY_M_S2 * GEOMETRY.liquid_height_m + 3000.0;
    const aerationW = (q_m3_s * pIn * Math.log(pOut / pIn)) / 0.60;
    const lightingW = (irradiance * GEOMETRY.illuminated_area_m2) / 2.5;
    const totalW = aerationW + lightingW;
    const totalKWh = (totalW * durationH) / 1000.0;
    const kW_per_m3 = (totalW / 1000.0) / (GEOMETRY.working_volume_L / 1000.0);
    return { aerationW, lightingW, totalW, totalKWh, kW_per_m3 };
  }

  function simulateRK4(speciesKey, opts) {
    const sp = SPECIES[speciesKey];
    const T = opts.temperature_C;
    const I = opts.irradiance_umol;
    const pH = opts.pH;
    const vvm = opts.vvm;
    const kLa = opts.kLa_h != null ? opts.kLa_h : estimateKlaFromVvm(vvm);
    const co2ppm = opts.co2_ppm;
    const yCO2 = co2ppm * 1e-6;
    const pressureAtm = opts.pressure_atm;
    const durationDays = opts.duration_days || 5.0;
    const durationH = durationDays * 24.0;
    const CT0 = opts.CT0_override != null ? opts.CT0_override : sp.CT0_default;
    const X0 = opts.X0_override ?? sp.X0;

    // Precalculo de factores invariantes en el tiempo
    const fI = Math.max(I, 0) / (sp.K_I + Math.max(I, 0));
    const fT = Math.exp(-Math.pow((T - sp.T_opt) / sp.sigma_T, 2));
    const fpH = Math.exp(-Math.pow((pH - sp.pH_opt) / sp.sigma_pH, 2));
    const muBase = sp.mu_max * fI * fT * fpH;
    const cStoich = sp.f_C / MOLAR_MASS_C;

    const { alpha0, alpha1, alpha2 } = carbonateFractions(pH, T);
    const cStar = co2Equilibrium(yCO2, T, pressureAtm);
    const maxSupply = co2GasSupplyRate(vvm, yCO2, T, pressureAtm);

    function deriv(X, CT) {
      const xPos = X > 0 ? X : 0;
      const ctPos = CT > 0 ? CT : 0;
      const fC = ctPos / (sp.K_C + ctPos);
      const mu = muBase * fC;
      const dX = (mu - sp.kd) * xPos;
      const rC = dX > 0 ? cStoich * dX : 0;
      let rtr = kLa * (cStar - alpha0 * ctPos);
      if (rtr > maxSupply) rtr = maxSupply;
      return { dX, dCT: rtr - rC, dMatm: rtr, mu, fC, rtr, rC };
    }

    // Mantener la misma malla de salida, con subpasos que resuelvan la
    // relajación del CO₂ disuelto aun a aireación alta y pH bajo.
    const sampleCount = 121;
    const sampleStep = durationH / (sampleCount - 1);
    const maxStep = Math.min(0.05, 0.9 / (kLa * alpha0));
    const subStepsPerSample = Math.ceil(sampleStep / maxStep);
    const dt = sampleStep / subStepsPerSample;

    function implicitCarbonStep(X, CT) {
      // Con la tasa de crecimiento evaluada al final del paso, el balance
      // de carbono es monótono en CT. El aporte gaseoso acota su raíz.
      let low = 0;
      let high = CT + dt * maxSupply;
      for (let i = 0; i < 48 && high - low > 1e-14; i++) {
        const ct = (low + high) / 2;
        const { mu, rtr } = deriv(X, ct);
        const biomassGain = X * Math.expm1((mu - sp.kd) * dt);
        const residual = ct - CT + cStoich * Math.max(biomassGain, 0) - dt * rtr;
        if (residual > 0) high = ct;
        else low = ct;
      }
      const ct = (low + high) / 2;
      const { mu } = deriv(X, ct);
      const biomassGain = X * Math.expm1((mu - sp.kd) * dt);
      const uptake = cStoich * Math.max(biomassGain, 0);
      return { X: X + biomassGain, CT: ct, transfer: ct - CT + uptake, uptake };
    }

    const t_days = new Array(sampleCount);
    const t_h = new Array(sampleCount);
    const X_arr = new Array(sampleCount);
    const CT_arr = new Array(sampleCount);
    const CT_mmol_arr = new Array(sampleCount);
    const Matm_arr = new Array(sampleCount);
    const Matm_mmol_arr = new Array(sampleCount);
    const mu_arr = new Array(sampleCount);
    const fC_arr = new Array(sampleCount);
    const rtr_arr = new Array(sampleCount);
    const rC_arr = new Array(sampleCount);

    let X = X0;
    let CT = CT0;
    let Matm = 0.0;
    let accumulatedUptake = 0.0;

    for (let s = 0; s < sampleCount; s++) {
      const curH = s * sampleStep;
      const dNow = deriv(X, CT);
      t_h[s] = curH;
      t_days[s] = curH / 24.0;
      X_arr[s] = X;
      CT_arr[s] = CT;
      CT_mmol_arr[s] = CT * 1000.0;
      Matm_arr[s] = Matm;
      Matm_mmol_arr[s] = Matm * 1000.0;
      mu_arr[s] = dNow.mu;
      fC_arr[s] = dNow.fC;
      rtr_arr[s] = dNow.rtr;
      rC_arr[s] = dNow.rC;

      if (s === sampleCount - 1) break;

      for (let k = 0; k < subStepsPerSample; k++) {
        const carbonSlope = cStoich * X * muBase * sp.K_C / ((sp.K_C + CT) ** 2);
        if (dt * (kLa * alpha0 + carbonSlope) > 1.2) {
          const step = implicitCarbonStep(X, CT);
          X = step.X;
          CT = step.CT;
          Matm += step.transfer;
          accumulatedUptake += step.uptake;
          continue;
        }

        const k1 = deriv(X, CT);
        const k2 = deriv(X + 0.5 * dt * k1.dX, CT + 0.5 * dt * k1.dCT);
        const k3 = deriv(X + 0.5 * dt * k2.dX, CT + 0.5 * dt * k2.dCT);
        const k4 = deriv(X + dt * k3.dX, CT + dt * k3.dCT);

        const nextCT = CT + (dt / 6.0) * (k1.dCT + 2 * k2.dCT + 2 * k3.dCT + k4.dCT);
        if (nextCT < 0) {
          const step = implicitCarbonStep(X, CT);
          X = step.X;
          CT = step.CT;
          Matm += step.transfer;
          accumulatedUptake += step.uptake;
          continue;
        }
        X += (dt / 6.0) * (k1.dX + 2 * k2.dX + 2 * k3.dX + k4.dX);
        CT = nextCT;
        Matm += (dt / 6.0) * (k1.dMatm + 2 * k2.dMatm + 2 * k3.dMatm + k4.dMatm);
        accumulatedUptake += (dt / 6.0) * (k1.rC + 2 * k2.rC + 2 * k3.rC + k4.rC);
      }
    }

    const Xf = X_arr[sampleCount - 1];
    const CTf = CT_arr[sampleCount - 1];
    const Matm_f = Matm_arr[sampleCount - 1];

    const deltaX = Math.max(Xf - X0, 0);
    const productivity = deltaX / durationDays;
    const deltaCBio = cStoich * deltaX;
    const co2EqBiomass_g_L = deltaCBio * MOLAR_MASS_CO2;
    const co2EqBiomassTotal_g = co2EqBiomass_g_L * GEOMETRY.working_volume_L;

    const deltaCFromInventory = Math.max(CT0 - CTf, 0);
    const deltaCAtmFixed = Math.max(deltaCBio - deltaCFromInventory, 0);
    const co2AtmFixed_g_L = deltaCAtmFixed * MOLAR_MASS_CO2;
    const co2InventoryUsed_g_L = Math.min(deltaCBio, deltaCFromInventory) * MOLAR_MASS_CO2;
    const co2AtmTransferred_g_L = Matm_f * MOLAR_MASS_CO2;

    const co2FedMol_L = maxSupply * durationH;
    const co2Fed_g_L = co2FedMol_L * MOLAR_MASS_CO2;
    const etaCO2_pct = co2FedMol_L > 0 ? (deltaCAtmFixed / co2FedMol_L) * 100.0 : 0.0;

    const energy = computeEnergy(vvm, I, pressureAtm, durationH);
    const specificEnergy = co2EqBiomassTotal_g > 1e-9 ? energy.totalKWh / co2EqBiomassTotal_g : Infinity;
    const massBalanceErr = Math.abs((CTf - CT0) + accumulatedUptake - Matm_f);
    const ugCmS = superficialGasVelocityCmS(vvm);

    return {
      species: sp,
      constants: { fI, fT, fpH, alpha0, alpha1, alpha2, cStar, kLa, maxSupply, ugCmS },
      series: {
        t_days,
        t_h,
        X: X_arr,
        CT: CT_arr,
        CT_mmol: CT_mmol_arr,
        Matm: Matm_arr,
        Matm_mmol: Matm_mmol_arr,
        mu: mu_arr,
        fC: fC_arr,
        rtr: rtr_arr,
        rC: rC_arr,
      },
      summary: {
        X0,
        Xf,
        CT0,
        CTf,
        productivity,
        co2EqBiomass_g_L,
        co2AtmFixed_g_L,
        co2InventoryUsed_g_L,
        co2AtmTransferred_g_L,
        co2Fed_g_L,
        etaCO2_pct,
        totalEnergy_kWh: energy.totalKWh,
        kW_per_m3: energy.kW_per_m3,
        specificEnergy,
        massBalanceErr,
        ugCmS,
      },
    };
  }

  return {
    GEOMETRY,
    SPECIES,
    carbonateFractions,
    henryCO2,
    co2Equilibrium,
    estimateKlaFromVvm,
    superficialGasVelocityCmS,
    simulateRK4,
  };
})();
