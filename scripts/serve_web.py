"""Sirve la aplicación local y ejecuta las corridas solicitadas desde la web."""

from __future__ import annotations

import argparse
from dataclasses import fields
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
import logging
from math import isfinite
from pathlib import Path
from threading import Lock
from urllib.parse import urlsplit

from pbr_sim.config import get_arthrospira_params, get_chlorella_params, get_default_geometry
from pbr_sim.optimization import optimize_operation
from pbr_sim.sensitivity import run_sobol_sensitivity
from pbr_sim.workbook import workbook_bytes

from .export_web_data import build_surface_grid

WEB_ROOT = Path(__file__).resolve().parents[1] / "web_demo"
ANALYSIS_LOCK = Lock()  # El integrador LSODA admite una corrida por proceso.
EXCEL_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
BASE_SAMPLES = 256
SURFACE_LIGHT = 180.0
SURFACE_VVM = 0.35


def scenario_parameters(payload: dict) -> dict:
    if not isinstance(payload, dict):
        raise ValueError("El escenario debe ser un objeto JSON.")

    def number(key: str, lower: float, upper: float) -> float:
        val = payload.get(key)
        if type(val) not in (int, float) or not lower <= val <= upper:
            raise ValueError(f"{key} debe estar entre {lower} y {upper}.")
        return float(val)

    return {
        "duration_days": number("duration_days", 1, 60),
        "pressure_atm": number("pressure_atm", 0.5, 1.2),
        "co2_ppm": number("co2_ppm", 200, 50000),
        "chlorella_ct0_mmol_L": number("chlorella_ct0_mmol_L", 0.05, 200),
        "arthrospira_ct0_mmol_L": number("arthrospira_ct0_mmol_L", 0.05, 200),
    }


def _json_number(value):
    """Los resultados indefinidos se muestran como celdas vacías."""
    return None if isinstance(value, float) and not isfinite(value) else value


def run_analysis(scenario: dict) -> dict:
    geometry = get_default_geometry()
    parameters = {
        key: scenario[key] for key in ("duration_days", "pressure_atm", "co2_ppm")
    }
    sobol, optimization, surfaces = {}, [], {}
    for species in (get_chlorella_params(), get_arthrospira_params()):
        ct0 = scenario[f"{species.key}_ct0_mmol_L"] / 1000.0
        options = {**parameters, "CT0_override": ct0}
        frame = run_sobol_sensitivity(
            species, geometry=geometry, base_samples=BASE_SAMPLES, **options
        )
        sobol[species.key] = [
            {key: _json_number(value) for key, value in row.items()}
            for row in frame.to_dict(orient="records")
        ]
        for weight in (0.0, 0.20):
            optimum = optimize_operation(species, geometry=geometry, energy_weight=weight, **options)
            optimization.append({
                item.name: _json_number(getattr(optimum, item.name))
                for item in fields(optimum) if item.name != "simulation"
            })
        surfaces[species.key] = build_surface_grid(
            species, geometry, **options, irradiance_umol=SURFACE_LIGHT, vvm=SURFACE_VVM
        )

    return {
        "scenario": {
            **scenario,
            "base_samples": BASE_SAMPLES,
            "surface_irradiance_umol": SURFACE_LIGHT,
            "surface_vvm": SURFACE_VVM,
        },
        "sobol": sobol,
        "optimization": optimization,
        "surfaces": surfaces,
    }


class WebHandler(SimpleHTTPRequestHandler):
    def end_headers(self):
        if not urlsplit(self.path).path.startswith("/api/"):
            self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def do_GET(self):
        if urlsplit(self.path).path == "/api/status":
            self._json(200, {"analysis": True, "excel": True})
        else:
            super().do_GET()

    def do_POST(self):
        route = urlsplit(self.path).path
        if route not in {"/api/analysis", "/api/excel"}:
            self._json(404, {"error": "Ruta inexistente."})
            return
        try:
            payload = self._read_json(4096 if route == "/api/analysis" else 4_000_000)
            if route == "/api/excel":
                sheets = payload.get("sheets") if isinstance(payload, dict) else None
                self._send(200, workbook_bytes(sheets), EXCEL_MIME, "resultados_pbr.xlsx")
                return
            scenario = scenario_parameters(payload)
            if not ANALYSIS_LOCK.acquire(blocking=False):
                self._json(409, {"error": "Ya se está calculando un escenario. Vuelve a intentarlo cuando termine."})
                return
            try:
                result = run_analysis(scenario)
            finally:
                ANALYSIS_LOCK.release()
            self._json(200, result)
        except ValueError as error:
            self._json(400, {"error": str(error)})
        except (BrokenPipeError, ConnectionResetError):
            return
        except Exception:
            logging.exception("Error procesando %s", route)
            self._json(500, {"error": "No se pudo completar la operación. Revisa la consola del servidor."})

    def _read_json(self, max_bytes: int):
        if self.headers.get_content_type() != "application/json":
            raise ValueError("Se requiere una solicitud JSON.")
        length = int(self.headers.get("Content-Length", "0"))
        if not 0 < length <= max_bytes:
            raise ValueError("La solicitud está vacía o excede el tamaño permitido.")
        return json.loads(self.rfile.read(length))

    def _json(self, status: int, payload: dict):
        body = json.dumps(payload, ensure_ascii=False, allow_nan=False).encode("utf-8")
        self._send(status, body, "application/json; charset=utf-8")

    def _send(self, status: int, body: bytes, content_type: str, filename: str | None = None):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        if filename:
            self.send_header("Content-Disposition", f'attachment; filename="{filename}"')
        self.end_headers()
        self.wfile.write(body)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8502)
    args = parser.parse_args()
    handler = partial(WebHandler, directory=str(WEB_ROOT))
    with ThreadingHTTPServer(("127.0.0.1", args.port), handler) as server:
        print(f"Fotobiorreactor disponible en http://127.0.0.1:{args.port}", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
