#!/usr/bin/env python3
# =============================================================================
# coverage/audit_global500.py — Fortune Global 500 + Fortune 500 Europe coverage.
#
# For every company on either list (coverage/fortune_lists_2026.json, taken
# from fortune.com's own ranking pages):
#   scraped      already in our companies table / companies.py
#   watchlisted  already on the "not published" watchlist
#   resolvable   a board exists on a supported ATS AND is verifiably THIS
#                company (identity check below) -> appended to companies.py
#   unreachable  nothing verifiable -> generated watchlist entry ("not
#                published" page) and re-probed monthly by
#                .github/workflows/coverage-reprobe.yml
#
# Identity (resolver.py alone accepts the first board with any job — too weak
# for names like "Shell", "AXA", "BP"):
#   greenhouse / smartrecruiters / recruitee / teamtailor: the board's own
#     company name must match the Fortune name (normalised);
#   lever / ashby (no company field): the name must appear as a whole word in
#     at least half of the board's first 10 job descriptions.
#
#   SUPABASE_URL=... SUPABASE_ANON_KEY=... ./venv/bin/python -I coverage/audit_global500.py [--reprobe]
# =============================================================================
import concurrent.futures as cf
import json
import os
import re
import sys
import unicodedata

import requests

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
import resolver as R  # noqa: E402

LISTS = os.path.join(ROOT, "coverage", "fortune_lists_2026.json")
WATCH_OUT = os.path.join(ROOT, "web", "lib", "watchlistGenerated.json")
REPORT = os.path.join(ROOT, "coverage", "global500_audit.json")
COMPANIES_PY = os.path.join(ROOT, "companies.py")
MARK = "# --- Fortune Global 500 / Fortune 500 Europe coverage audit (coverage/audit_global500.py) ---"

SUFFIX = re.compile(
    r"\b(group|groupe|gruppe|holding|holdings|ag|se|sa|s\.a|plc|nv|n\.v|bv|spa|s\.p\.a|ab|asa|oyj|as|a/s|"
    r"gmbh|kgaa|co|company|corp|corporation|inc|ltd|limited|international|the|& co)\b", re.I)


def norm(s):
    s = unicodedata.normalize("NFKD", s or "").encode("ascii", "ignore").decode().lower()
    s = s.replace("&", " and ")
    s = SUFFIX.sub(" ", s)
    return re.sub(r"[^a-z0-9]+", " ", s).strip()


def scraped_names():
    url = os.environ["SUPABASE_URL"].rstrip("/") + "/rest/v1/companies"
    key = os.environ.get("SUPABASE_ANON_KEY") or os.environ["SUPABASE_SERVICE_KEY"]
    names, off = set(), 0
    while True:
        r = requests.get(url, headers={"apikey": key, "Authorization": "Bearer " + key},
                         params={"select": "name", "offset": off, "limit": 1000}, timeout=60)
        r.raise_for_status()
        b = r.json()
        names |= {x["name"] for x in b}
        off += 1000
        if len(b) < 1000:
            break
    names |= set(re.findall(r'"name":\s*"([^"]+)"', open(COMPANIES_PY).read()))
    return {norm(n): n for n in names if norm(n)}


def watchlisted():
    w = open(os.path.join(ROOT, "web", "lib", "watchlist.ts")).read()
    return {norm(n) for n in re.findall(r'name:\s*"([^"]+)"', w)}


def word_in(core, text):
    return bool(core) and re.search(r"(?<![a-z0-9])" + re.escape(core) + r"(?![a-z0-9])", norm(text)) is not None


def identity(ats, token, name):
    core = norm(name)
    try:
        if ats == "greenhouse":
            d = requests.get(f"https://boards-api.greenhouse.io/v1/boards/{token}", timeout=10).json()
            return word_in(core, d.get("name", "")) or norm(d.get("name", "")) == core
        if ats == "smartrecruiters":
            d = requests.get(f"https://api.smartrecruiters.com/v1/companies/{token}/postings?limit=5", timeout=10).json()
            return any(word_in(core, (p.get("company") or {}).get("name", "")) for p in d.get("content", []))
        if ats == "recruitee":
            d = requests.get(f"https://{token}.recruitee.com/api/offers/", timeout=10).json()
            return any(word_in(core, o.get("company_name", "")) for o in d.get("offers", [])[:5])
        if ats == "teamtailor":
            x = requests.get(f"https://{token}.teamtailor.com/jobs.rss", timeout=10).text
            t = re.search(r"<channel>\s*<title>([^<]*)</title>", x)
            return bool(t) and word_in(core, t.group(1))
        if ats == "lever":
            d = requests.get(f"https://api.lever.co/v0/postings/{token}?mode=json&limit=10", timeout=10).json()
            texts = [p.get("descriptionPlain", "") + " " + p.get("additionalPlain", "") for p in d[:10]]
        elif ats == "ashby":
            d = requests.get(f"https://api.ashbyhq.com/posting-api/job-board/{token}", timeout=10).json()
            texts = [j.get("descriptionPlain", "") for j in d.get("jobs", [])[:10]]
        else:
            return False
        return bool(texts) and sum(word_in(core, t) for t in texts) * 2 >= len(texts)
    except Exception:
        return False


# Identity, part 2: for the four ATSs whose name evidence is weak (lever,
# ashby, recruitee, teamtailor) at least one job must be in the company's HQ
# country (from the Fortune list). Rejects homonyms such as a Belgian "CFE" for
# Mexico's CFE or a Finnish "Humana" for the US insurer. Greenhouse and
# SmartRecruiters expose the employer's official name, which is enough on its
# own (multinationals often run national boards).
COUNTRY_KEYS = {"U.S.": ["united states", "usa", "us", "u.s."], "U.K.": ["united kingdom", "uk", "gb", "england", "scotland", "wales"],
                "Mainland China": ["china", "cn"], "South Korea": ["korea", "kr"], "Netherlands": ["netherlands", "nederland", "nl"],
                "Belgium": ["belgium", "belgie", "belgique", "be"], "Germany": ["germany", "deutschland", "de"], "France": ["france", "fr"]}
WEAK = {"lever", "ashby", "recruitee", "teamtailor"}


def job_locations(ats, token):
    try:
        if ats == "lever":
            return [(p.get("categories") or {}).get("location", "") for p in requests.get(f"https://api.lever.co/v0/postings/{token}?mode=json", timeout=15).json()]
        if ats == "ashby":
            return [j.get("location", "") for j in requests.get(f"https://api.ashbyhq.com/posting-api/job-board/{token}", timeout=15).json()["jobs"]]
        if ats == "recruitee":
            return [f'{o.get("city","")} {o.get("country","")}' for o in requests.get(f"https://{token}.recruitee.com/api/offers/", timeout=15).json()["offers"]]
        if ats == "teamtailor":
            x = requests.get(f"https://{token}.teamtailor.com/jobs.rss", timeout=15).text
            return [" ".join(m) for m in re.findall(r"<tt:city>([^<]*)</tt:city>.*?<tt:country>([^<]*)</tt:country>", x, re.S)] or re.findall(r"<tt:location>([^<]*)", x)
    except Exception:
        return []
    return []


def hq_match(ats, token, country, city):
    if ats not in WEAK:
        return True
    keys = [k for k in [(country or "").lower(), (city or "").lower(), *COUNTRY_KEYS.get(country, [])] if k]
    return any(re.search(r"(?<![a-z])" + re.escape(k) + r"(?![a-z])", (loc or "").lower()) for loc in job_locations(ats, token) for k in keys)


def verified(e, r):
    """Identity (name) + for weak ATSs, HQ-country evidence."""
    return bool(r.get("ats") and r.get("identity") and hq_match(r["ats"], r["token"], e.get("country"), e.get("hqCity")))


def probe(name):
    res = R.resolve_company(name, cache=None)
    if not res.get("ats"):
        return {"ats": None}
    ok = identity(res["ats"], res["token"], name)
    return {"ats": res["ats"], "token": res["token"], "jobs": res.get("count", 0), "identity": ok}


def write_outputs(entries):
    # companies.py: append verified boards in one marked block (idempotent).
    add = sorted((e for e in entries.values() if e["status"] == "resolvable"), key=lambda e: e["name"])
    src = open(COMPANIES_PY).read()
    if MARK in src:
        src = src[:src.index(MARK)].rstrip() + "\n"
    if add:
        block = "\n" + MARK + "\nCOMPANIES += [\n" + "".join(
            f'    {{"name": {json.dumps(e["name"])}, "ats": "{e["ats"]}", "token": {json.dumps(e["token"])}}},\n' for e in add) + "]\n"
        src += block
    open(COMPANIES_PY, "w").write(src)
    # Watchlist: one honest "not published" entry per unreachable company.
    gen = [{"name": e["name"], "sector": e["sector"] or "Other", "hqCity": e["hqCity"],
            "reason": "Not found on a job board we read (Greenhouse, Lever, Ashby, SmartRecruiters, Recruitee, Teamtailor) — re-checked monthly.",
            "lists": e["lists"]} for e in sorted(entries.values(), key=lambda e: e["name"]) if e["status"] == "unreachable"]
    json.dump(gen, open(WATCH_OUT, "w"), indent=0, ensure_ascii=False)
    json.dump(sorted(entries.values(), key=lambda e: e["name"]), open(REPORT, "w"), indent=1, ensure_ascii=False)
    c = {s: sum(e["status"] == s for e in entries.values()) for s in ("scraped", "watchlisted", "resolvable", "unreachable")}


def main():
    lists = json.load(open(LISTS))
    entries = {}
    for key, lst in lists.items():
        for c in lst["companies"]:
            e = entries.setdefault(c["name"], {"name": c["name"], "lists": [], "country": c["country"], "hqCity": c["hqCity"], "sector": c["sector"]})
            e["lists"].append(f'{lst["title"]} #{c["rank"]}')
    have, watch = scraped_names(), watchlisted()
    todo = []
    for e in entries.values():
        n = norm(e["name"])
        if n in have:
            e["status"], e["ourName"] = "scraped", have[n]
        elif n in watch:
            e["status"] = "watchlisted"
        else:
            todo.append(e)
    print(f"{len(entries)} companies: scraped {sum(e.get('status')=='scraped' for e in entries.values())}, "
          f"watchlisted {sum(e.get('status')=='watchlisted' for e in entries.values())}, to probe {len(todo)}", flush=True)
    with cf.ThreadPoolExecutor(12) as ex:
        for e, r in zip(todo, ex.map(lambda e: probe(e["name"]), todo)):
            if verified(e, r):
                e.update(status="resolvable", ats=r["ats"], token=r["token"], jobs=r["jobs"])
            else:
                e["status"] = "unreachable"
                if r.get("ats"):
                    e["rejected"] = f'{r["ats"]}:{r["token"]} (board found, identity not verified)'
    write_outputs(entries)
    print("RESULT", json.dumps(c), "| boards found but identity rejected:", sum("rejected" in e for e in entries.values()))


def reprobe():
    """Monthly: re-probe every generated watchlist company. Read-only — prints
    a Markdown summary (for the Actions run page) of any that now have a
    verifiable board, and exits 0 either way."""
    gen = json.load(open(WATCH_OUT))
    with cf.ThreadPoolExecutor(12) as ex:
        res = list(ex.map(lambda w: probe(w["name"]), gen))
    found = [(w, r) for w, r in zip(gen, res) if r.get("ats") and r.get("identity")]
    print(f"## Watchlist re-probe\n\nRe-checked {len(gen)} companies that had no board on a supported ATS.\n")
    if not found:
        print("No change: none of them has a verifiable board yet.")
    else:
        print(f"**{len(found)} now have a verifiable board** — run `coverage/audit_global500.py` to add them:\n")
        for w, r in found:
            print(f"- {w['name']}: {r['ats']} board `{r['token']}` ({r['jobs']} open jobs)")
    with open(os.environ.get("REPROBE_OUT", os.devnull), "w") as f:
        json.dump([{"name": w["name"], **r} for w, r in found], f)


def recheck():
    """Re-apply the identity + HQ-country rule to every board already found in
    the last audit (resolvable, or found-but-rejected) and rewrite the outputs.
    No full re-probe."""
    entries = {e["name"]: e for e in json.load(open(REPORT))}
    for e in entries.values():
        found = e.get("ats") or ("rejected" in e)
        if not found:
            continue
        ats, token = (e["ats"], e["token"]) if e.get("ats") else e["rejected"].split(" ")[0].split(":", 1)
        r = {"ats": ats, "token": token, "jobs": e.get("jobs", 0), "identity": identity(ats, token, e["name"])}
        for k in ("ats", "token", "jobs", "rejected"):
            e.pop(k, None)
        if verified(e, r):
            e.update(status="resolvable", ats=ats, token=token, jobs=r["jobs"])
        else:
            e.update(status="unreachable", rejected=f"{ats}:{token} (board found, identity not verified)")
    write_outputs(entries)
    c = {s: sum(e["status"] == s for e in entries.values()) for s in ("scraped", "watchlisted", "resolvable", "unreachable")}
    print("RESULT", json.dumps(c), "| boards found but identity rejected:", sum("rejected" in e for e in entries.values()))


if __name__ == "__main__":
    reprobe() if "--reprobe" in sys.argv else recheck() if "--recheck" in sys.argv else main()
