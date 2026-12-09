#!/usr/bin/env python3
"""READ-ONLY: count median-eligible active ads per candidate role family.
Eligibility mirrors web/lib/data.ts mapRow + lib/stats.ts annualMidpointEur:
region != NONEMEA, disclosed (not none/parsed_suspect), EMEA currency,
non-trainee title, annualised midpoint passes width + [20k, 500k) gates."""
import os, re, sys, json, collections, urllib.request, urllib.parse
url = os.environ["SUPABASE_URL"].rstrip("/"); key = os.environ.get("SUPABASE_ANON_KEY") or os.environ["SUPABASE_SERVICE_KEY"]
EMEA = set("EUR GBP CHF SEK DKK NOK PLN CZK HUF RON BGN HRK ISK ILS AED SAR QAR KWD BHD OMR EGP ZAR NGN KES MAD TND TRY UAH GEL RSD".split())
TRAINEE = re.compile(r"\b(intern|interns|internship|working[- ]student|werkstudent(?:in)?|apprentice|apprenticeship|apprenti(?:e|ssage)?|trainee|traineeship|praktik(?:um|ant(?:in)?)|stagiaire|alternance|alternant(?:e)?|dual study|duales studium|ausbildung|azubi|dhbw|placement (?:year|student)|sandwich (?:year|placement)|graduate scheme)\b", re.I)

def annual(r):
    lo, hi = r["salary_eur_min"], r["salary_eur_max"]
    if isinstance(lo, (int, float)) and isinstance(hi, (int, float)) and lo > 0 and hi > 0 and lo > hi: lo, hi = hi, lo
    p = (r["salary_period"] or "year").lower()
    if isinstance(lo, (int, float)) and lo > 0 and isinstance(hi, (int, float)) and hi > 0:
        if lo < 1000 and hi >= 10000: return None
        if hi / lo > (4 if p == "year" else 3): return None
    v = [x for x in (lo, hi) if isinstance(x, (int, float)) and x > 0]
    if not v: return None
    m = sum(v) / len(v)
    if p == "month":
        if m <= 25000:
            m *= 12
            if m < 35000: return None
    elif p == "hour" and m <= 400: m *= 1720
    return None if (m < 20000 or m >= 500000) else m

def eligible(r):
    if r["region"] == "NONEMEA" or r["salary_source"] in (None, "none", "parsed_suspect"): return False
    if (r["currency"] or "EUR").upper() not in EMEA or TRAINEE.search(r["title"] or ""): return False
    return annual(r) is not None

# Priority order: the most specific pattern claims a title first.
CANDIDATES = [
    ("Technical Program Manager", r"\btechnical program(me)? manager\b|\btpm\b"),
    ("Program Manager", r"\bprogram(me)? manager\b|\bprogrammmanager\b"),
    ("Project Manager", r"\bproject manager\b|\bprojektmanager(in)?\b|\bprojektleiter(in)?\b|\bprojectleider\b|\bchef de projet\b|\bproject lead\b"),
    ("Site Reliability Engineer", r"\bsite reliability\b|\bsre\b"),
    ("Solutions Architect", r"\bsolutions? architect\b"),
    ("IT Support", r"\bit[- ]support\b|\bhelp ?desk\b|\bservice desk\b|\bdesktop support\b|\bit technician\b|\b(1st|2nd|first|second)[- ]line support\b"),
    ("Revenue Operations", r"\brevenue operations\b|\brev ?ops\b|\bsales operations\b|\bsales ops\b"),
    ("Sales Manager / Head of Sales", r"\bsales manager\b|\bhead of sales\b|\bsales director\b|\bdirector of sales\b|\bvp,? (of )?sales\b|\bvertriebsleiter(in)?\b"),
    ("Partnerships Manager", r"\bpartnerships? manager\b|\bpartner manager\b|\balliances? manager\b|\bchannel manager\b"),
    ("Growth", r"\bgrowth (manager|marketer|marketing manager|lead|hacker|analyst|product manager)\b|\bhead of growth\b"),
    ("Customer Operations", r"\bcustomer operations\b|\bcustomer ops\b|\bcx operations\b|\bsupport operations\b"),
    ("Trust & Safety", r"\btrust (&|and) safety\b|\bcontent moderat|\bintegrity (analyst|specialist)\b"),
    ("Fraud / Risk Analyst", r"\bfraud\b|\brisk analyst\b|\bcredit risk\b|\brisk (manager|specialist|officer)\b"),
    ("Supply Chain & Logistics", r"\bsupply chain\b|\blogistics (manager|coordinator|specialist|analyst|planner|lead)\b|\blogistik\b|\bdemand planner\b|\bsupply planner\b|\bs&op\b|\binventory (planner|manager|analyst)\b"),
    ("Procurement", r"\bprocurement\b|\bpurchasing (manager|specialist|agent|lead)\b|\bstrategic buyer\b|\beinkäufer(in)?\b|\bstrategischer einkauf\b|\bsourcing manager\b"),
]
CRE = [(n, re.compile(p, re.I)) for n, p in CANDIDATES]

def fetch():
    rows, off = [], 0
    cols = "id,title,role_family,region,salary_source,currency,salary_eur_min,salary_eur_max,salary_period"
    while True:
        q = urllib.parse.urlencode({"select": cols, "status": "eq.active", "order": "id", "offset": off, "limit": 1000})
        req = urllib.request.Request(f"{url}/rest/v1/job_postings?{q}", headers={"apikey": key, "Authorization": f"Bearer {key}"})
        b = json.load(urllib.request.urlopen(req, timeout=120)); rows += b; off += 1000
        if len(b) < 1000: return rows

def match(title):
    for n, rx in CRE:
        if rx.search(title or ""): return n
    return None

if __name__ == "__main__":
    rows = fetch()
    elig = [r for r in rows if eligible(r)]
    other = sum(1 for r in elig if r["role_family"] == "Other")
    print(f"active {len(rows)}  median-eligible {len(elig)}  Other {other} ({other/len(elig):.1%})")
    out = {}
    for n, _ in CANDIDATES:
        hit = [r for r in elig if match(r["title"]) == n]
        src = collections.Counter(r["role_family"] for r in hit)
        out[n] = {"eligible": len(hit), "fromOther": src.get("Other", 0), "sources": src.most_common(5),
                  "examples": [r["title"] for r in hit[:4]]}
        print(f"{n:30} eligible={len(hit):4}  fromOther={src.get('Other',0):3}  sources={src.most_common(4)}")
    json.dump(out, open(sys.argv[1] if len(sys.argv) > 1 else "/dev/null", "w"), indent=1)
