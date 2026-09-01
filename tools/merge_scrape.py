#!/usr/bin/env python3
"""Rebuild one year of data.js from a fresh rs.ge scrape.

Replaces every record for the given year, so a restated month is corrected
rather than duplicated. Other years are left untouched.

    python3 tools/merge_scrape.py 2026 [tools/scrape.json]

Input format (what tools/scrape_rsge.js produces):
    {"<Month>|<Type>": [[count, amount] x 31 canonical buckets]}
"""
import json
import sys
from pathlib import Path

ROOT    = Path(__file__).resolve().parent.parent
DATA_JS = ROOT / "data.js"
YEAR    = int(sys.argv[1]) if len(sys.argv) > 1 else 2026
SCRAPE  = Path(sys.argv[2]) if len(sys.argv) > 2 else ROOT / "tools" / "scrape.json"
NB = 31  # canonical buckets

MONTH_ORDER = ["All","January","February","March","April","May","June","July",
               "August","September","October","November","December"]
PUBLISHED_MIN = 100_000   # a month is "published" only if Salary has real volume

# ── load ────────────────────────────────────────────────────────────────
raw = DATA_JS.read_text(encoding="utf-8")
payload = json.loads(raw[raw.index("{") : raw.rstrip().rstrip(";").rindex("}") + 1])
scrape = json.loads(SCRAPE.read_text(encoding="utf-8"))

# ── derive any missing "<Month>|All" as the sum of that month's types ────
# Verified against every month rs.ge served both for: the All series equals
# the sum of the individual types exactly, to the cent.
months = {k.split("|")[0] for k in scrape}
derived = []
for m in months:
    if f"{m}|All" in scrape:
        continue
    parts = [v for k, v in scrape.items() if k.startswith(m + "|")]
    if not parts:
        continue
    scrape[f"{m}|All"] = [[sum(p[i][0] for p in parts),
                           round(sum(p[i][1] for p in parts), 2)] for i in range(NB)]
    derived.append(f"{m}|All")

# ── drop months rs.ge hasn't actually published yet ──────────────────────
# This is exactly the defect this script was written to fix: Apr/May/Oct/Dec
# 2026 sat in data.js carrying 24-or-fewer people each, i.e. a period that was
# mid-load or simply not there yet.
salary = {k.split("|")[0]: sum(b[0] for b in v)
          for k, v in scrape.items() if k.endswith("|Salary")}
unpublished = {m for m in months
               if m != "All" and salary.get(m, 0) < PUBLISHED_MIN}

# ── build records ───────────────────────────────────────────────────────
new = []
for key, buckets in scrape.items():
    month, typ = key.split("|")
    if month in unpublished:
        continue
    if sum(b[0] for b in buckets) == 0:      # series with no people at all
        continue
    new.append({"y": YEAR, "m": month, "t": typ,
                "b": [[int(c), round(float(a), 2)] for c, a in buckets]})

old = [r for r in payload["records"] if r["y"] == YEAR]
records = [r for r in payload["records"] if r["y"] != YEAR] + new
records.sort(key=lambda r: (r["y"],
                            MONTH_ORDER.index(r["m"]) if r["m"] in MONTH_ORDER else 99,
                            r["t"]))

payload["records"] = records
payload["years"]   = sorted({r["y"] for r in records})
payload["months"]  = [m for m in MONTH_ORDER if any(r["m"] == m for r in records)]
payload["types"]   = sorted({r["t"] for r in records})

DATA_JS.write_text(
    "// Auto-generated. Do not edit by hand.\nwindow.SALARY_DATA = "
    + json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + ";\n",
    encoding="utf-8")

print(f"derived      : {derived or 'none'}")
print(f"unpublished  : {sorted(unpublished) or 'none'} (dropped)")
print(f"{YEAR} records : {len(old)} -> {len(new)}")
print(f"total records: {len(records)}")
print(f"months kept  : {sorted({r['m'] for r in new}, key=MONTH_ORDER.index)}")
print(f"data.js      : {DATA_JS.stat().st_size:,} bytes")
