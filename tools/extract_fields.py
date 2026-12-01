"""Probe PDFs -> src/fields.json: {"Sheet!Cell": {page, x, y, w, h, align, valign, size, bold}} in PDF points,
origin bottom-left (pdf-lib convention).

usage: python3 tools/extract_fields.py template/ src/fields.json
"""
import json, os, re, subprocess, sys
sys.path.insert(0, os.path.dirname(__file__))
from fieldcells import SHEETS

WORD = re.compile(r'<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">(Q\d{4})</word>')


def tags(pdf):
    html = subprocess.run(["pdftotext", "-bbox", pdf, "-"], capture_output=True, text=True, check=True).stdout
    out, page_h = {}, None
    for i, chunk in enumerate(html.split("<page ")[1:]):
        page_h = float(re.search(r'height="([\d.]+)"', chunk).group(1))
        for m in WORD.finditer(chunk):
            out[m.group(5)] = (i, *map(float, m.group(1, 2, 3, 4)), page_h)
    return out


def main(tdir, dst):
    ids = json.load(open(os.path.join(tdir, "sonda-ids.json")))
    tl, br = tags(os.path.join(tdir, "sonda-tl.pdf")), tags(os.path.join(tdir, "sonda-br.pdf"))
    missing = [t for t in ids if t not in tl or t not in br]
    if missing:
        sys.exit("Etichette non trovate: " + ", ".join(f"{t}={ids[t]['sheet']}!{ids[t]['cell']}" for t in missing))
    fields = {}
    for t, info in ids.items():
        page, x0, top, _, _, h = tl[t]
        page2, _, _, x1, bottom, _ = br[t]
        assert page == page2 == SHEETS.index(info["sheet"]), (t, info)
        fields[f"{info['sheet']}!{info['cell']}"] = {
            "page": page, "x": round(x0, 1), "y": round(h - bottom, 1),
            "w": round(x1 - x0, 1), "h": round(bottom - top, 1), "align": info["align"][0], "valign": info["align"][1],
            "size": info["align"][2], "bold": info["align"][3]}
    json.dump(fields, open(dst, "w"), indent=0, sort_keys=True)
    print(len(fields), "campi")


if __name__ == "__main__":
    main(*sys.argv[1:3])
