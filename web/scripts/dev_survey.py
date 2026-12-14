"""Stack Overflow Developer Survey -> web/lib/devSurvey.json

Self-reported total compensation of full-time employed respondents in Europe,
by role, per survey year, in EUR. Shown on the site as its own labelled card
("Developer survey (self-reported, YEAR)") — NEVER blended into advertised
figures, medians, gates or rankings.

Licence: the survey data is published under the Open Database License (ODbL
1.0), contents under the Database Contents License (DbCL 1.0); commercial use
is permitted. Medians we publish are a "Produced Work" (ODbL 4.3): attribution
notice required, shown on every card and on /methodology.

Inputs (download from github.com/StackExchange/Survey, packages/archive/<year>;
the repo stores them via Git LFS, so fetch from media.githubusercontent.com):
  python3 -I web/scripts/dev_survey.py 2024=/path/results.csv 2025=/path/results.csv \
      2026=/path/survey_results_public.csv > web/lib/devSurvey.json
"""
import csv
import json
import statistics
import sys
from collections import Counter, defaultdict

csv.field_size_limit(10**9)
N_MIN = 8  # same gate as an advertised median

# Survey role -> site role family. Conservative: only where the survey option
# is clearly the same job. Ambiguous options are left out on purpose, e.g.
# "Data scientist or machine learning specialist" (two of our families),
# "Developer, AI" (AI-app developer, not an ML engineer), "Security
# professional" (analysts too), "Architect, software or solutions",
# design/UX (includes researchers), solutions/implementation engineers.
ROLE_MAP = {
    "Developer, full-stack": "Software Engineer",
    "Software engineer": "Software Engineer",
    "Developer, back-end": "Backend",
    "Developer, front-end": "Frontend",
    "Developer, mobile": "Mobile",
    "Developer, embedded applications or devices": "Hardware/Embedded",
    "Hardware Engineer": "Hardware/Embedded",
    "Hardware engineer": "Hardware/Embedded",
    "DevOps specialist": "DevOps/Platform",
    "DevOps engineer or professional": "DevOps/Platform",
    "Engineer, site reliability": "DevOps/Platform",
    "Site reliability engineer": "DevOps/Platform",
    "Platform engineer": "DevOps/Platform",
    "Cloud infrastructure engineer": "DevOps/Platform",
    "Data engineer": "Data Engineer",
    "Data scientist": "Data Scientist",
    "AI/ML engineer": "ML/AI Engineer",
    "Engineering manager": "Engineering Manager",
    "Product manager": "Product Manager",
    "Project manager": "Project Manager",
    "Data or business analyst": "Data Analyst",
    "Developer, QA or test": "QA/Test",
    "System administrator": "IT/SysAdmin",
}

# Survey country name -> the site's country name. Europe only (the site's
# scope); Russia and Belarus are outside our coverage.
COUNTRIES = {
    "United Kingdom of Great Britain and Northern Ireland": "United Kingdom",
    "Czech Republic": "Czechia", "Czechia": "Czechia",
    "Republic of Moldova": "Moldova", "Republic of North Macedonia": "North Macedonia",
    "North Macedonia": "North Macedonia", "Bosnia and Herzegovina": "Bosnia and Herzegovina",
}
for c in ["Austria", "Belgium", "Bulgaria", "Croatia", "Cyprus", "Denmark", "Estonia", "Finland", "France",
          "Germany", "Greece", "Hungary", "Ireland", "Italy", "Latvia", "Lithuania", "Luxembourg", "Malta",
          "Netherlands", "Poland", "Portugal", "Romania", "Slovakia", "Slovenia", "Spain", "Sweden",
          "Switzerland", "Norway", "Iceland", "Serbia", "Ukraine", "Albania", "Montenegro", "Turkey"]:
    COUNTRIES[c] = c


def full_time(row: dict, year: int) -> bool:
    emp = row.get("Employment", "")
    if year <= 2024:
        return emp == "Employed, full-time"
    # 2025+: "Employed" plus EmploymentAddl; part-time hours or full-time
    # study listed there means not a full-time salary.
    addl = row.get("EmploymentAddl", "")
    return emp == "Employed" and "Engaged in paid work" not in addl and "Attending school (full-time)" not in addl


def num(v: str):
    try:
        x = float(v)
    except (TypeError, ValueError):
        return None
    return x if x == x and x > 0 else None


def load(year: int, path: str):
    role_col = "Role" if year >= 2026 else "DevType"
    total_col = "Compensation" if year >= 2026 else "CompTotal"
    rows, unmapped, ratios = [], Counter(), []
    with open(path, encoding="utf-8-sig", newline="") as f:
        for r in csv.DictReader(f):
            usd = num(r.get("ConvertedCompYearly"))
            cur = (r.get("Currency") or "").split()[0] if r.get("Currency") else ""
            tot = num(r.get(total_col))
            # Stack Overflow's own EUR->USD rate, implied by euro-paid respondents.
            if cur == "EUR" and usd and tot:
                ratios.append(usd / tot)
            country = COUNTRIES.get(r.get("Country", ""))
            if not country or not full_time(r, year) or usd is None:
                continue
            role = ROLE_MAP.get(r.get(role_col, ""))
            if not role:
                unmapped[r.get(role_col, "")] += 1
                continue
            rows.append((role, country, cur, tot, usd))
    usd_per_eur = statistics.median(ratios)
    out = []
    for role, country, cur, tot, usd in rows:
        eur = tot if cur == "EUR" and tot else usd / usd_per_eur
        if 5_000 <= eur <= 1_000_000:  # drop typos (e.g. monthly entered as annual)
            out.append((role, country, eur))
    return out, unmapped, usd_per_eur


def q(vals, p):
    s = sorted(vals)
    k = (len(s) - 1) * p
    lo = int(k)
    return s[lo] + (s[min(lo + 1, len(s) - 1)] - s[lo]) * (k - lo)


def main():
    years = {}
    for arg in sys.argv[1:]:
        y, path = arg.split("=", 1)
        years[int(y)] = path
    roles = defaultdict(dict)
    meta_rates, report = {}, {}
    for year, path in sorted(years.items()):
        rows, unmapped, rate = load(year, path)
        meta_rates[year] = round(rate, 4)
        by_role = defaultdict(list)
        by_rc = defaultdict(list)
        for role, country, eur in rows:
            by_role[role].append(eur)
            by_rc[(role, country)].append(eur)
        for role, vals in by_role.items():
            if len(vals) < N_MIN:
                continue
            countries = sorted(
                ({"country": c, "median": round(statistics.median(v)), "n": len(v)}
                 for (r, c), v in by_rc.items() if r == role and len(v) >= N_MIN),
                key=lambda x: -x["median"])
            roles[role][str(year)] = {
                "median": round(statistics.median(vals)), "p25": round(q(vals, 0.25)), "p75": round(q(vals, 0.75)),
                "n": len(vals), "countries": countries,
            }
        report[year] = {"usable": len(rows), "unmapped_top": unmapped.most_common(12)}
    json.dump({
        "meta": {
            "source": "Stack Overflow Annual Developer Survey",
            "sourceUrl": "https://survey.stackoverflow.co/",
            "licence": "Open Database License (ODbL) 1.0",
            "licenceUrl": "https://opendatacommons.org/licenses/odbl/1-0/",
            "years": sorted(years),
            "usdPerEur": meta_rates,
            "population": "Full-time employed respondents in Europe; self-reported total annual compensation, converted to EUR",
            "gate": N_MIN,
        },
        "roles": roles,
    }, sys.stdout, indent=1, sort_keys=True)
    print(json.dumps(report, indent=1), file=sys.stderr)


if __name__ == "__main__":
    main()
