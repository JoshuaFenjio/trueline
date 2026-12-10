#!/usr/bin/env python3
# =============================================================================
# logo_sweep_v3.py — a VERIFIED, OWN-DOMAIN logo for every company we can.
#
# Domains (never guessed):
#   curated   web/lib/companyMeta.ts  website: "..."          (hand-checked)
#   verified  web/lib/companyDomains.ts COMPANY_DOMAINS         (earlier sweeps:
#             own-domain postings / identity-checked / manual)
#   own-domain NEW: the company publishes one of its live job ads from this
#             domain (careers.acme.com -> acme.com). ATS / job-board hosts are
#             excluded — greenhouse.io is not the employer's domain.
#   No name -> domain construction for new companies: that is a guess.
#
# Icons (from the company's OWN domain only, verified to load):
#   the homepage's <link rel="icon" | "apple-touch-icon" | "shortcut icon">,
#   else https://<domain>/favicon.ico. Accepted only if a GET returns 200 with
#   an image content-type (or an .ico/.png/.svg body) of >= 100 bytes. No
#   third-party favicon service is consulted.
#
# Output: web/lib/companyIcons.json  {company: {domain, icon, source}}
# served by /logo/[slug] (302 to the icon). Re-runnable; idempotent.
#
#   SUPABASE_URL=... SUPABASE_ANON_KEY=... ./venv/bin/python -I logo_sweep_v3.py
# =============================================================================
import concurrent.futures as cf
import html
import json
import os
import re
import sys
from urllib.parse import urljoin, urlsplit

import requests

ROOT = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(ROOT, "web", "lib", "companyIcons.json")
REST = os.environ["SUPABASE_URL"].rstrip("/") + "/rest/v1/job_postings"
KEY = os.environ.get("SUPABASE_ANON_KEY") or os.environ["SUPABASE_SERVICE_KEY"]
H = {"apikey": KEY, "Authorization": "Bearer " + KEY}
UA = {"User-Agent": "Mozilla/5.0 (compatible; SalaryRadar logo check)"}

# Hosts that belong to an ATS / job board / CDN, never to the employer.
NOT_EMPLOYER = re.compile(
    r"(greenhouse\.io|lever\.co|ashbyhq\.com|smartrecruiters\.com|recruitee\.com|teamtailor\.com|"
    r"personio\.(de|com)|workable\.com|himalayas\.app|landing\.jobs|germantechjobs\.de|itjobs\.pt|"
    r"join\.com|bamboohr\.com|workday|myworkdayjobs|icims|taleo|successfactors|jobvite|breezy\.hr|"
    r"recruitcrm|softgarden|onlyfy|rexx-systems|dvinci|jobs\.ch|stepstone|indeed|linkedin|"
    r"adzuna|reed\.co\.uk|welcometothejungle|wttj|jobteaser|hibob|pinpointhq|comeet|homerun\.co|"
    r"cloudfront\.net|amazonaws\.com|google\.com|azurewebsites|herokuapp|webflow\.io|wixsite|"
    r"notion\.site|github\.io|jobylon|polymer\.co|occupop|factorial|kenjo|jobs\.lu|cvwarehouse)", re.I)
TWO_LEVEL = {"co.uk", "org.uk", "ac.uk", "com.tr", "co.za", "com.au", "co.il", "com.pl", "com.br", "co.at", "com.cy", "com.mt", "com.gr"}


def registrable(host):
    host = host.lower().strip(".")
    parts = host.split(".")
    if len(parts) < 2:
        return None
    last2 = ".".join(parts[-2:])
    return ".".join(parts[-3:]) if last2 in TWO_LEVEL and len(parts) >= 3 else last2


def known_domains():
    meta = open(os.path.join(ROOT, "web", "lib", "companyMeta.ts")).read()
    curated = {}
    for m in re.finditer(r'^\s+"?([^":\n]+?)"?:\s*\{[^}\n]*?website:\s*"([^"]+)"', meta, re.M):
        curated[m.group(1)] = (m.group(2), "curated")
    dom = open(os.path.join(ROOT, "web", "lib", "companyDomains.ts")).read()
    verified = {}
    for m in re.finditer(r'^\s+"?([^":\n]+?)"?:\s*"([a-z0-9.-]+\.[a-z]{2,})",?\s*$', dom, re.M):
        verified[m.group(1)] = (m.group(2), "verified")
    return curated, verified


def active_companies():
    out, off = {}, 0
    while True:
        r = requests.get(REST, headers=H, params={"select": "company,url", "status": "eq.active", "order": "id",
                                                  "offset": off, "limit": 1000}, timeout=120)
        r.raise_for_status()
        b = r.json()
        for row in b:
            out.setdefault(row["company"], []).append(row.get("url") or "")
        off += 1000
        if len(b) < 1000:
            return out


def own_domain(urls):
    """The employer's own domain, from job ads it hosts itself (majority vote)."""
    votes = {}
    for u in urls:
        host = urlsplit(u).hostname or ""
        if not host or NOT_EMPLOYER.search(host):
            continue
        d = registrable(host)
        if d:
            votes[d] = votes.get(d, 0) + 1
    return max(votes, key=votes.get) if votes else None


ICON_RE = re.compile(r'<link\b[^>]*rel=["\']?([^"\'>]*icon[^"\'>]*)["\']?[^>]*>', re.I)
HREF_RE = re.compile(r'href=["\']([^"\']+)["\']', re.I)


def is_image(resp):
    ct = (resp.headers.get("content-type") or "").lower()
    body = resp.content[:4096]
    if len(resp.content) < 100:
        return False
    if ct.startswith("image/"):
        return True
    # Some servers send .ico as octet-stream / text: sniff the bytes.
    return body[:4] in (b"\x00\x00\x01\x00", b"\x89PNG") or body.lstrip()[:4] in (b"<svg", b"<?xm") or body[:3] == b"GIF"


def probe(domain):
    """Verified own-domain icon URL for `domain`, or None."""
    s = requests.Session()
    s.headers.update(UA)
    candidates = []
    for base in (f"https://{domain}/", f"https://www.{domain}/"):
        try:
            r = s.get(base, timeout=8, allow_redirects=True)
        except requests.RequestException:
            continue
        if r.status_code >= 400:
            continue
        final = r.url
        # Only trust icons declared by the domain's own homepage.
        if registrable(urlsplit(final).hostname or "") != domain:
            continue
        links = []
        for m in ICON_RE.finditer(r.text[:200_000]):
            tag = m.group(0)
            h = HREF_RE.search(tag)
            if h:
                rel = m.group(1).lower()
                rank = 0 if "apple-touch" in rel else 1 if "icon" in rel else 2
                links.append((rank, urljoin(final, html.unescape(h.group(1)))))
        candidates += [u for _, u in sorted(links)]
        candidates.append(urljoin(final, "/favicon.ico"))
        break
    seen = set()
    for u in candidates:
        if u in seen or u.startswith("data:"):
            continue
        seen.add(u)
        host = urlsplit(u).hostname or ""
        if registrable(host) != domain:
            continue  # icon must live on the company's own domain
        try:
            r = s.get(u, timeout=8, allow_redirects=True)
        except requests.RequestException:
            continue
        if r.status_code == 200 and is_image(r):
            return u
    return None


def main():
    curated, verified = known_domains()
    companies = active_companies()
    plan = {}
    for co, urls in companies.items():
        if co in curated:
            plan[co] = curated[co]
        elif co in verified:
            plan[co] = verified[co]
        else:
            d = own_domain(urls)
            if d:
                plan[co] = (d, "own-domain")
    print(f"active companies {len(companies)} | known domain: curated {sum(1 for v in plan.values() if v[1]=='curated')}, "
          f"verified {sum(1 for v in plan.values() if v[1]=='verified')}, own-domain new {sum(1 for v in plan.values() if v[1]=='own-domain')}")
    domains = sorted({d for d, _ in plan.values()})
    icons = {}
    with cf.ThreadPoolExecutor(32) as ex:
        for d, icon in zip(domains, ex.map(probe, domains)):
            icons[d] = icon
    out = {co: {"domain": d, "icon": icons[d], "source": src} for co, (d, src) in sorted(plan.items()) if icons.get(d)}
    with open(OUT, "w") as f:
        json.dump(out, f, indent=0, ensure_ascii=False, sort_keys=True)
    ads = {co: len(u) for co, u in companies.items()}
    tot_ads = sum(ads.values())
    have = set(out)
    print(f"verified own-domain icons: {len(have)} companies of {len(companies)} "
          f"({len(have)/len(companies):.1%}); ads covered {sum(ads[c] for c in have)}/{tot_ads} "
          f"({sum(ads[c] for c in have)/tot_ads:.1%})")
    failed = [co for co in plan if co not in out]
    print(f"known domain but icon failed verification: {len(failed)}")
    json.dump({"companies": len(companies), "ads": tot_ads,
               "known": {k: sum(1 for v in plan.values() if v[1] == k) for k in ("curated", "verified", "own-domain")},
               "iconOk": len(have), "adsCovered": sum(ads[c] for c in have),
               "failed": sorted(failed, key=lambda c: -ads[c])[:40]},
              open(sys.argv[1] if len(sys.argv) > 1 else os.devnull, "w"), indent=1)


if __name__ == "__main__":
    main()
