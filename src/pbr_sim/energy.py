"""Modelo de consumo energetico del fotobiorreactor (aireacion + iluminacion)."""

from __future__ import annotations

import math
from dataclasses import dataclass

from .config import OperatingConditions, ReactorGeometry

WATER_DENSITY_KG_M3: float = 997.0
GRAVITY_M_S2: float = 9.80665
PA_PER_ATM: float = 101325.0


@dataclass(frozen=True)
class EnergyBreakdown:
    """Desglose de potencia y energia consumida durante el cultivo."""

    aeration_power_W: float
    lighting_power_W: float
    total_power_W: float
    total_energy_kWh: float


def compute_energy_consumption(
    geometry: ReactorGeometry,
    conditions: OperatingConditions,
    compressor_efficiency: float = 0.60,
    sparger_drop_Pa: float = 3000.0,
    led_efficacy_umol_per_J: float = 2.5,
) -> EnergyBreakdown:
    """Estima el consumo energetico total (aireacion isotermica + LEDs).

    - Potencia de aireacion: compresion isotermica desde P_atm hasta
      P_atm + rho*g*H_liq + dP_difusor.
    - Potencia de iluminacion: flujo fotonico requerido sobre el area
      lateral iluminada dividido entre la eficacia fotonica del LED.
    """
    # Caudal volumetrico de aire en m3/s
    q_gas_L_min = conditions.vvm * geometry.working_volume_L
    q_gas_m3_s = q_gas_L_min / (1000.0 * 60.0)

    p_in_Pa = conditions.pressure_atm * PA_PER_ATM
    hydrostatic_Pa = WATER_DENSITY_KG_M3 * GRAVITY_M_S2 * geometry.liquid_height_m
    p_out_Pa = p_in_Pa + hydrostatic_Pa + sparger_drop_Pa

    aeration_power_W = (q_gas_m3_s * p_in_Pa * math.log(p_out_Pa / p_in_Pa)) / compressor_efficiency

    # Flujo fotonico total (umol/s) / eficacia LED (umol/J) = Watts (J/s)
    photon_flux_umol_s = conditions.irradiance_umol * geometry.illuminated_area_m2
    lighting_power_W = photon_flux_umol_s / led_efficacy_umol_per_J

    total_power_W = aeration_power_W + lighting_power_W
    total_energy_kWh = (total_power_W * conditions.duration_h) / 1000.0

    return EnergyBreakdown(
        aeration_power_W=aeration_power_W,
        lighting_power_W=lighting_power_W,
        total_power_W=total_power_W,
        total_energy_kWh=total_energy_kWh,
    )
