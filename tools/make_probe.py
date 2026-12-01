"""Two probe workbooks: a unique tag in every app-written cell, aligned top-left in one and
bottom-right in the other, so the PDF positions of the tags give each cell's rectangle.

usage: python3 tools/make_probe.py template/referto-vuoto.xlsx template/  -> sonda-tl.xlsx, sonda-br.xlsx, sonda-ids.json
"""
import json, os, sys
import openpyxl
from openpyxl.styles import Alignment, Font
sys.path.insert(0, os.path.dirname(__file__))
from fieldcells import field_cells

VARIANTS = {"tl": ("left", "top"), "br": ("right", "bottom")}


def main(src, outdir):
    cells = field_cells(src)
    ids = {}
    n = 0
    for sheet, lst in cells.items():
        for coord, align, bounds in lst:
            n += 1
            ids[f"Q{n:04d}"] = {"sheet": sheet, "cell": coord, "align": align, "bounds": bounds}
    for v, (h, vert) in VARIANTS.items():
        wb = openpyxl.load_workbook(src)
        for tag, info in ids.items():
            c = wb[info["sheet"]][info["cell"]]
            c.value = tag
            c.font = Font(name="Arial", size=5)
            c.alignment = Alignment(horizontal=h, vertical=vert, shrink_to_fit=True)
        for ws in wb.worksheets:
            ws.protection.sheet = False
        wb.save(os.path.join(outdir, f"sonda-{v}.xlsx"))
    json.dump(ids, open(os.path.join(outdir, "sonda-ids.json"), "w"), indent=0)
    print(n, "celle")


if __name__ == "__main__":
    main(*sys.argv[1:3])
