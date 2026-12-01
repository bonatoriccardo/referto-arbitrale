"""Blank template: same workbook with every app-written cell emptied. Edits the XML in place so
checkboxes, drawings and print settings survive (openpyxl would drop them).

usage: python3 tools/make_template.py template/referto.xlsx template/referto-vuoto.xlsx
"""
import re, sys, zipfile, os
sys.path.insert(0, os.path.dirname(__file__))
from fieldcells import field_cells

SHEET_FILES = {"Mail": "sheet2", "CARTELLINO": "sheet3", "MOD A": "sheet4",
               "MOD C": "sheet5", "MOD C1": "sheet6", "MOD D": "sheet7"}

# Any cell element: self-closing or with body.
CELL = re.compile(r'<c r="([A-Z]+[0-9]+)"([^>]*?)(/>|>(.*?)</c>)', re.S)


def blank(xml, coords):
    def sub(m):
        if m.group(1) not in coords:
            return m.group(0)
        attrs = re.sub(r'\s+t="[^"]*"', "", m.group(2))
        return f'<c r="{m.group(1)}"{attrs}/>'
    return CELL.sub(sub, xml)


def main(src, dst):
    cells = field_cells(src)
    with zipfile.ZipFile(src) as zin, zipfile.ZipFile(dst, "w", zipfile.ZIP_DEFLATED) as zout:
        for item in zin.infolist():
            if item.filename == "xl/calcChain.xml":
                continue  # stale after removing formulas; Excel rebuilds it
            data = zin.read(item.filename)
            if item.filename == "[Content_Types].xml":
                data = data.replace(b'<Override PartName="/xl/calcChain.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.calcChain+xml"/>', b"")
            if item.filename == "xl/_rels/workbook.xml.rels":
                data = re.sub(rb'<Relationship Id="[^"]+" Type="[^"]+/calcChain" Target="calcChain.xml"/>', b"", data)
            for sheet, f in SHEET_FILES.items():
                if item.filename == f"xl/worksheets/{f}.xml":
                    data = blank(data.decode("utf-8"), {c for c, _, _ in cells[sheet]}).encode("utf-8")
            zout.writestr(item, data)


if __name__ == "__main__":
    main(*sys.argv[1:3])
