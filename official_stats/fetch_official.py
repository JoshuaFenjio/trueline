#!/usr/bin/env python3
"""Import official pay statistics for the 'Official statistics' context card.

Sources (official downloads only):
  * ONS ASHE Table 14.7a — Annual pay, gross (£), full-time employee jobs,
    UK, by SOC 2020 4-digit occupation. Latest edition (2026 provisional).
  * Eurostat SES 2022, dataset earn_ses22_49 — Mean annual gross earnings
    (EUR) by ISCO-08 major group x country, NACE B-S (whole economy except
    households/extra-territorial), all enterprise sizes (10+ where 'Total'
    is not published). SES only breaks occupation down to ISCO major
    group (1 digit) and publishes MEANS for annual earnings, not medians.

Writes web/lib/officialStats.json. These figures are CONTEXT ONLY: they are
never blended into any SalaryRadar median, gate or ranking (see
web/lib/officialStats.ts). Re-run when a new ASHE edition lands:
    ./venv/bin/pip install openpyxl requests
    ./venv/bin/python -I official_stats/fetch_official.py
"""
import datetime, io, json, os, sys, tempfile, zipfile
import requests, openpyxl

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "web", "lib", "officialStats.json")
UA = {"User-Agent": "Mozilla/5.0 (official-stats importer)"}

ASHE_PAGE = "https://www.ons.gov.uk/employmentandlabourmarket/peopleinwork/earningsandworkinghours/datasets/occupation4digitsoc2010ashetable14"
ASHE_EDITION = "2026provisional"
ASHE_ZIP = ("https://www.ons.gov.uk/file?uri=/employmentandlabourmarket/peopleinwork/earningsandworkinghours/"
            f"datasets/occupation4digitsoc2010ashetable14/{ASHE_EDITION}/ashetable14{ASHE_EDITION}.zip")
SES_DATASET = "earn_ses22_49"
SES_API = f"https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/{SES_DATASET}"
SES_PAGE = f"https://ec.europa.eu/eurostat/databrowser/view/{SES_DATASET}/default/table"


def num(v):
    """ASHE cells: number, or 'x' / '..' / ':' for suppressed -> None."""
    return round(float(v), 1) if isinstance(v, (int, float)) else None


def fetch_ashe():
    r = requests.get(ASHE_ZIP, headers=UA, timeout=120)
    r.raise_for_status()
    with tempfile.TemporaryDirectory() as d:
        zipfile.ZipFile(io.BytesIO(r.content)).extractall(d)
        name = next(f for f in os.listdir(d) if "14.7a" in f and "Annual pay - Gross" in f)
        wb = openpyxl.load_workbook(os.path.join(d, name), read_only=True, data_only=True)
        ws = wb["Full-Time"]
        title = str(next(ws.iter_rows(max_row=1, values_only=True))[0]).strip()
        rows = list(ws.iter_rows(min_row=1, max_row=6, values_only=True))
        header = rows[4]  # Description | Code | jobs | Median | change | Mean | change | 10 | 20 | 25 | 30 | 40 | 60 | 70 | 75 | 80 | 90
        assert header[0] == "Description" and header[3] == "Median" and header[5] == "Mean", header
        pct_cols = {int(h): i for i, h in enumerate(header) if isinstance(h, (int, float))}
        occ = {}
        for row in ws.iter_rows(min_row=6, values_only=True):
            code = str(row[1] or "").strip().strip("'")
            if len(code) != 4 or not code.isdigit():
                continue
            occ[code] = {
                "name": str(row[0]).strip(),
                "jobsThousand": num(row[2]),
                "median": num(row[3]),
                "mean": num(row[5]),
                "p25": num(row[pct_cols[25]]) if 25 in pct_cols else None,
                "p75": num(row[pct_cols[75]]) if 75 in pct_cols else None,
            }
    year = int(ASHE_EDITION[:4])
    return {
        "source": "ONS Annual Survey of Hours and Earnings (ASHE), Table 14.7a",
        "title": title, "edition": ASHE_EDITION, "year": year, "provisional": "provisional" in ASHE_EDITION,
        "measure": "Gross annual pay, full-time employee jobs (median)", "currency": "GBP", "geo": "United Kingdom",
        "classification": "SOC 2020 (4-digit unit group)", "url": ASHE_PAGE, "download": ASHE_ZIP,
        "occupations": occ,
    }


def fetch_ses():
    params = {"format": "JSON", "lang": "EN", "sex": "T", "unit": "EUR", "indic_se": "ERN", "nace_r2": "B-S"}
    r = requests.get(SES_API, params=params, headers=UA, timeout=120)
    r.raise_for_status()
    d = r.json()
    dims, sizes = d["id"], d["size"]
    cat = {k: d["dimension"][k]["category"] for k in dims}
    inv = {k: {v: c for c, v in cat[k]["index"].items()} for k in dims}

    def coords(flat):
        out = {}
        for k, n in reversed(list(zip(dims, sizes))):
            out[k] = inv[k][flat % n]
            flat //= n
        return out

    by = {}
    for flat, v in d["value"].items():
        c = coords(int(flat))
        by.setdefault((c["geo"], c["isco08"]), {})[c["sizeclas"]] = v
    values = {}
    for (geo, isco), sz in by.items():
        if "TOTAL" in sz:
            val, scope = sz["TOTAL"], "all enterprises"
        elif "GE10" in sz:
            val, scope = sz["GE10"], "enterprises with 10+ employees"
        else:
            continue
        values.setdefault(isco, {})[cat["geo"]["label"][geo]] = {"mean": round(float(val)), "scope": scope}
    return {
        "source": "Eurostat Structure of Earnings Survey 2022, " + SES_DATASET,
        "title": d.get("label"), "year": int(list(cat["time"]["label"])[0]), "updated": d.get("updated"),
        "measure": "Mean annual gross earnings (mean, not median)", "currency": "EUR",
        "classification": "ISCO-08 major group (1-digit)", "url": SES_PAGE, "download": r.url,
        "groups": {k: cat["isco08"]["label"][k] for k in values},
        "values": values,
    }


if __name__ == "__main__":
    ashe, ses = fetch_ashe(), fetch_ses()
    out = {"retrieved": datetime.date.today().isoformat(), "ashe": ashe, "ses": ses}
    with open(OUT, "w") as f:
        json.dump(out, f, indent=1, ensure_ascii=False, sort_keys=True)
    print(f"ASHE {ashe['edition']}: {len(ashe['occupations'])} SOC 4-digit occupations")
    print(f"SES {ses['year']}: {len(ses['values'])} ISCO groups x {len(next(iter(ses['values'].values())))} geos")
    print("wrote", os.path.relpath(OUT))
