from io import BytesIO

import pytest
from openpyxl import load_workbook

from pbr_sim.config import get_chlorella_params
from pbr_sim.optimization import optimize_operation
from pbr_sim.sensitivity import run_sobol_sensitivity
from pbr_sim.workbook import workbook_bytes


def test_sobol_uses_requested_scenario(monkeypatch):
    observed = []

    def evaluate(species, geometry, conditions):
        observed.append(conditions)
        return conditions.temperature_C + conditions.pH, 0.0

    monkeypatch.setattr("pbr_sim.sensitivity.evaluate_fast_metrics", evaluate)
    frame = run_sobol_sensitivity(
        get_chlorella_params(), base_samples=8, duration_days=15, pressure_atm=0.75,
        co2_ppm=600, CT0_override=0.001,
    )
    assert len(frame) == 5
    assert len(observed) == 56
    assert all((c.duration_days, c.pressure_atm, c.co2_ppm, c.CT0_override) == (15, 0.75, 600, 0.001) for c in observed)
    assert len({c.temperature_C for c in observed}) > 1


def test_sobol_uniform_response_is_undefined(monkeypatch):
    monkeypatch.setattr("pbr_sim.sensitivity.evaluate_fast_metrics", lambda **kwargs: (0.0, 0.0))
    frame = run_sobol_sensitivity(get_chlorella_params(), base_samples=8)
    assert frame[["S1", "ST"]].isna().all().all()


def test_optimization_uses_requested_horizon_in_final_run():
    result = optimize_operation(
        get_chlorella_params(), duration_days=12, pressure_atm=0.8, co2_ppm=550,
        CT0_override=0.001, maxiter=1, popsize=4,
    )
    last = result.simulation.timeseries.iloc[-1]
    assert last["time_days"] == pytest.approx(12)
    assert result.simulation.timeseries.iloc[0]["CT_mol_L"] == pytest.approx(0.001)


def test_excel_records_numeric_values_and_literal_text():
    data = workbook_bytes([{
        "name": "Resultados",
        "rows": [["Etiqueta", "Valor"], ["=1+1", 0.62], ["Sin dato", None]],
    }])
    workbook = load_workbook(BytesIO(data))
    sheet = workbook["Resultados"]
    assert sheet["A2"].data_type == "s"
    assert sheet["A2"].value == "=1+1"
    assert sheet["B2"].value == pytest.approx(0.62)
    assert sheet["B3"].value is None
    assert sheet.freeze_panes == "A2"


def test_excel_rejects_unaligned_rows():
    with pytest.raises(ValueError, match="mismo número"):
        workbook_bytes([{"name": "Resultados", "rows": [["Días", "Biomasa"], [2]]}])
