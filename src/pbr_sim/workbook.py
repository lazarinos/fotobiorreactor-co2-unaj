"""Libros Excel con valores numéricos y texto de las corridas."""

from io import BytesIO
from math import isfinite
import re

from openpyxl import Workbook
from openpyxl.cell.cell import ILLEGAL_CHARACTERS_RE
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter


def workbook_bytes(sheets: list[dict]) -> bytes:
    if not isinstance(sheets, list) or not 1 <= len(sheets) <= 20:
        raise ValueError("Se requiere entre 1 y 20 hojas.")

    workbook = Workbook()
    workbook.remove(workbook.active)
    names = set()
    for sheet in sheets:
        name = sheet.get("name") if isinstance(sheet, dict) else None
        if not isinstance(name, str) or not re.fullmatch(r"[\w .-]{1,31}", name) or name.casefold() in names:
            raise ValueError("Cada hoja necesita un nombre válido y único.")
        names.add(name.casefold())
        rows = sheet.get("rows")
        if not isinstance(rows, list) or not rows or len(rows) > 32000:
            raise ValueError("Cada hoja necesita una cabecera y hasta 32 000 filas.")
        header = rows[0]
        if not isinstance(header, list) or not 1 <= len(header) <= 50 or not all(isinstance(x, str) for x in header):
            raise ValueError("La cabecera debe contener los nombres de las columnas.")

        tab = workbook.create_sheet(name)
        widths = [0] * len(header)
        for i, row in enumerate(rows, 1):
            if not isinstance(row, list) or len(row) != len(header):
                raise ValueError("Las filas deben tener el mismo número de columnas que la cabecera.")
            for j, value in enumerate(row, 1):
                cell = tab.cell(i, j)
                if isinstance(value, str):
                    cell.value = ILLEGAL_CHARACTERS_RE.sub("", value)[:32767]
                    cell.data_type = "s"
                    widths[j - 1] = max(widths[j - 1], len(value))
                elif value is None or isinstance(value, (bool, int, float)):
                    if isinstance(value, float) and not isfinite(value):
                        value = None
                    cell.value = value
                else:
                    raise ValueError("Las celdas solo admiten texto, números y valores vacíos.")

        tab.freeze_panes = "A2"
        tab.auto_filter.ref = tab.dimensions
        for cell in tab[1]:
            cell.fill = PatternFill("solid", fgColor="12313A")
            cell.font = Font(bold=True, color="FFFFFF")
            cell.alignment = Alignment(wrap_text=True, vertical="center")
        tab.row_dimensions[1].height = 32
        for j, width in enumerate(widths, 1):
            tab.column_dimensions[get_column_letter(j)].width = min(60, max(16, width + 3))

    buffer = BytesIO()
    workbook.save(buffer)
    return buffer.getvalue()
