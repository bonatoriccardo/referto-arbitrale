"""Which cells the app writes: every input (unlocked) or formula cell inside each printed sheet's print area."""
import openpyxl
from openpyxl.utils import range_boundaries

# Order = page order of the blank template PDF (Excel tab order, DatiReferto excluded).
SHEETS = ["Mail", "CARTELLINO", "MOD A", "MOD C", "MOD C1", "MOD D"]


def field_cells(path):
    """-> {sheet: [(coord, (horizontal, vertical, font_size, bold), (min_col, min_row, max_col, max_row))]} using merged-range top-left cells."""
    wb = openpyxl.load_workbook(path)
    out = {}
    for name in SHEETS:
        ws = wb[name]
        c1, r1, c2, r2 = range_boundaries(ws.print_area.split("!")[1].replace("$", ""))
        merged = {}
        for m in ws.merged_cells.ranges:
            merged[(m.min_row, m.min_col)] = m.bounds
            for r in range(m.min_row, m.max_row + 1):
                for c in range(m.min_col, m.max_col + 1):
                    if (r, c) != (m.min_row, m.min_col):
                        merged[(r, c)] = None  # covered cell
        cells = []
        for row in ws.iter_rows(min_row=r1, max_row=r2, min_col=c1, max_col=c2):
            for c in row:
                key = (c.row, c.column)
                if merged.get(key, 0) is None:
                    continue
                is_formula = isinstance(c.value, str) and c.value.startswith("=")
                if c.protection.locked is False or is_formula:
                    bounds = merged.get(key) or (c.column, c.row, c.column, c.row)
                    cells.append((c.coordinate, (c.alignment.horizontal or "general", c.alignment.vertical or "bottom", float(c.font.sz or 10), bool(c.font.b)), bounds))
        out[name] = cells
    return out
