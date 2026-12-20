"""Export data.js to data/rs_ge_income_statistics.xlsx (one row per year × month × type × bracket).

    python3 tools/export_xlsx.py
"""
import json
import re
from pathlib import Path

from openpyxl import Workbook
from openpyxl.styles import Font
from openpyxl.utils import get_column_letter

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "rs_ge_income_statistics.xlsx"

src = (ROOT / "data.js").read_text(encoding="utf-8")
data = json.loads(re.search(r"window\.SALARY_DATA\s*=\s*(\{.*\})\s*;?\s*$", src, re.S).group(1))

month_order = {m: i for i, m in enumerate(data["months"])}
type_order = {t: i for i, t in enumerate(data["types"])}
records = sorted(data["records"], key=lambda r: (r["y"], month_order[r["m"]], type_order[r["t"]]))


def label(rng):
    return f"{rng['lo']:,}+" if rng["hi"] is None else f"{rng['lo']:,}–{rng['hi']:,}"


wb = Workbook()
ws = wb.active
ws.title = "Data"
header = ["Year", "Month", "Type", "Income Range (GEL)", "Range From", "Range To",
          "Number of Individuals", "Taxable Income (GEL)"]
ws.append(header)
for r in records:
    for rng, (count, income) in zip(data["ranges"], r["b"]):
        ws.append([r["y"], r["m"], r["t"], label(rng), rng["lo"], rng["hi"], count, income])

for cell in ws[1]:
    cell.font = Font(bold=True)
ws.freeze_panes = "A2"
ws.auto_filter.ref = ws.dimensions
for i, width in enumerate([7, 11, 13, 18, 11, 11, 20, 22], start=1):
    ws.column_dimensions[get_column_letter(i)].width = width
for row in ws.iter_rows(min_row=2, min_col=7, max_col=8):
    row[0].number_format = "#,##0"
    row[1].number_format = "#,##0.00"

about = wb.create_sheet("About")
for line in [
    ["Source", "Revenue Service of Georgia — https://rs.ge/statistics"],
    ["Measure", "Taxable (gross) income declared at source, per person, by income bracket"],
    ["Month = All", "rs.ge's whole-year figure for that year"],
    ["Type = All", "Sum of all income types"],
    ["Generated from", "data.js via tools/export_xlsx.py — regenerate after every data update"],
]:
    about.append(line)
about.column_dimensions["A"].width = 16
about.column_dimensions["B"].width = 80

OUT.parent.mkdir(exist_ok=True)
wb.save(OUT)
print(f"Wrote {OUT.relative_to(ROOT)}: {ws.max_row - 1:,} rows")
