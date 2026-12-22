"""Pruebas unitarias de verificacion fisica y cierre de balances de masa."""

from __future__ import annotations

import math

import pytest

from pbr_sim.chemistry import (
    carbonate_fractions,
    co2_equilibrium_conc,
    co2_gas_supply_rate_mol_L_h,
    co2_transfer_rate_mol_L_h,
)
from pbr_sim.config import (
    PRESSURE_JULIACA_ATM,
    PRESSURE_SEA_LEVEL_ATM,
    get_arthrospira_params,
    get_chlorella_params,
    get_default_conditions,
    get_default_geometry,
)
from pbr_sim.reactor import simulate_reactor


def test_geometry_matches_document() -> None:
    g = get_default_geometry()
    assert math.isclose(g.geometric_volume_L, 7.854, abs_tol=1e-3)
    assert math.isclose(g.working_volume_L, 6.283, abs_tol=1e-3)


def test_henry_equilibrium_at_25C_1atm() -> None:
    c_star = co2_equilibrium_conc(co2_mole_fraction=420e-6, temperature_C=25.0, pressure_atm=1.0)
    assert math.isclose(c_star * 1e6, 14.28, abs_tol=1e-2)


def test_juliaca_pressure_reduces_equilibrium_co2() -> None:
    c_sea = co2_equilibrium_conc(420e-6, 25.0, PRESSURE_SEA_LEVEL_ATM)
    c_jul = co2_equilibrium_conc(420e-6, 25.0, PRESSURE_JULIACA_ATM)
    assert c_jul < c_sea
    assert math.isclose(c_jul / c_sea, 0.62, abs_tol=1e-4)


def test_carbonate_fractions_sum_to_one() -> None:
    for pH in [6.5, 7.5, 8.5, 9.5, 10.5]:
        a0, a1, a2 = carbonate_fractions(pH=pH, temperature_C=25.0)
        assert math.isclose(a0 + a1 + a2, 1.0, abs_tol=1e-12)
        assert a0 > 0 and a1 > 0 and a2 > 0


def test_gas_transfer_never_exceeds_gas_supply() -> None:
    max_supply = co2_gas_supply_rate_mol_L_h(vvm=0.20, co2_mole_fraction=420e-6, temperature_C=26.0, pressure_atm=1.0)
    r_tr = co2_transfer_rate_mol_L_h(
        CT=0.0,
        kLa_h=500.0,  # kLa extremo para forzar saturacion del suministro
        pH=9.5,
        temperature_C=26.0,
        co2_mole_fraction=420e-6,
        vvm=0.20,
        pressure_atm=1.0,
        enforce_gas_supply_limit=True,
    )
    assert r_tr <= max_supply + 1e-12


@pytest.mark.parametrize("species_fn", [get_chlorella_params, get_arthrospira_params])
def test_mass_balance_closure(species_fn) -> None:
    geom = get_default_geometry()
    sp = species_fn()
    cond = get_default_conditions(sp)
    res = simulate_reactor(species=sp, geometry=geom, conditions=cond)
    assert res.summary.mass_balance_error_mol_L < 1e-6
    assert res.summary.Xf_g_L > sp.X0
    assert res.summary.total_energy_kWh > 0
