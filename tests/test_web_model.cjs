const { test } = require("node:test");
const assert = require("node:assert/strict");

global.window = {};
require("../web_demo/js/model.js");
require("../web_demo/data/python_reference.js");

const { simulateRK4 } = window.PBRModel;
const base = {
  temperature_C: 26, irradiance_umol: 120, pH: 7.5,
  vvm: 0.20, co2_ppm: 425, pressure_atm: 0.62, duration_days: 5,
};

test("los casos fijos de verificación conservan la concordancia con Python", () => {
  for (const species of ["chlorella", "arthrospira"]) {
    const ref = window.PBR_PYTHON_DATA.reference_runs[`juliaca_${species}`];
    const result = simulateRK4(species, ref.conditions);
    const errors = result.series.X.map((x, i) => Math.abs(x - ref.X[i]) / ref.X[i]);
    assert.ok(Math.max(...errors) < 0.0001);
    assert.ok(result.summary.massBalanceErr < 1e-15);
  }
});

test("una corrida larga de alta aireación mantiene el balance de carbono", () => {
  const options = { ...base, pH: 6.5, vvm: 3, duration_days: 60, CT0_override: 0.2 };
  const result = simulateRK4("chlorella", options);
  assert.equal(result.series.t_days.at(-1), 60);
  assert.ok(result.series.CT.every((ct) => Number.isFinite(ct) && ct >= 0));
  assert.ok(result.summary.massBalanceErr < 1e-10);
  assert.ok(Math.abs(result.series.Matm.at(-1)) < options.CT0_override);
});

test("el caso rígido por demanda alta sigue siendo finito", () => {
  const result = simulateRK4("chlorella", {
    ...base, vvm: 3, duration_days: 60, co2_ppm: 50000, irradiance_umol: 600,
  });
  assert.ok(result.series.X.every(Number.isFinite));
  assert.ok(result.series.CT.every((ct) => Number.isFinite(ct) && ct >= 0));
  assert.ok(result.summary.massBalanceErr < 1e-10);
});

test("la biomasa inicial del estudio cambia la evolución del carbono", () => {
  const original = simulateRK4("chlorella", base);
  const changed = simulateRK4("chlorella", { ...base, X0_override: 0.30 });
  assert.equal(changed.series.X[0], 0.30);
  assert.notEqual(changed.summary.CTf, original.summary.CTf);
  assert.ok(Math.abs(changed.summary.Xf - 3 * original.summary.Xf) > 1e-4);
});
