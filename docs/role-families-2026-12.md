# New role families from "Other" and its neighbours — 2026-12-09

Rule: a family is created only where the real classifier (`pipeline.classify_role`)
gives **≥ 8 median-eligible active ads** (the site's own gates: EMEA currency,
non-trainee title, annualised base in [€20k, €500k)). Otherwise a candidate is
merged into the closest existing family as a synonym, or left alone.

## Outcome per candidate

| Candidate | Result | Median-eligible ads | Where they came from |
|---|---|--:|---|
| Project Manager | **created** | 339 | Operations 252, Software Engineer 29, Consultant 16, Marketing 6 |
| Solutions Architect | **created** | 270 | Solutions Engineer 255, ML/AI Engineer 9 |
| IT Support | **created** | 229 | IT/SysAdmin 195, Support 25, Software Engineer 9 |
| Sales Manager / Head of Sales | **created** ("Sales Manager") | 124 | Account Executive 120, BizDev 3, Other 1 |
| Site Reliability Engineer | **created** | 95 | DevOps/Platform 95 |
| Fraud / Risk Analyst | **created** ("Fraud & Risk") | 31 | Compliance 27, Finance 4 |
| Program Manager | **created** | 30 | Operations 22, Account Executive 3 (includes TPM) |
| Growth | **created** | 24 | Marketing 12, Performance Marketing 12 |
| Supply Chain & Logistics | **created** | 19 | Other 15, Operations 4 |
| Revenue Operations | **created** | 17 | BizOps 17 |
| Procurement | **created** | 15 | Operations 10, Other 5 |
| Technical Program Manager | merged → Program Manager | 5 | Operations 4 |
| Partnerships Manager | merged → BizDev/Partnerships (already this role) | 37 | BizDev/Partnerships 35, Other 2 |
| Customer Operations | too thin — unchanged (Operations) | 6 | Operations 3 |
| Trust & Safety | too thin — stays Other | 4 | Other 4 (was misfiled as Health & Safety by "safety specialist"; now guarded) |

Growth *product* managers stay Product Manager; supply-chain consultants stay
Consultant; fraud data scientists stay Data Scientist.

## "Other"

These candidates barely lived in "Other": only ~27 median-eligible ads came
from it. Most were absorbed by neighbouring families (Operations, Solutions
Engineer, IT/SysAdmin, DevOps, Account Executive).

- Median-eligible active ads: **4,183 → 4,160 (21.9% → 21.7%)**
- Whole corpus (63,983 rows, incl. expired): **12,342 → 12,273 (19.3% → 19.2%)**

What remains in "Other" is a different mix (compensation, data-centre, regional
leadership, etc.) and needs its own audit to shrink further.

## Reclassification

`reclassify_supabase.py --apply`: 3,965 of 63,983 rows changed family; a second
run changes 0 (idempotent). The same script also re-applied `classify_level` to
stored seniority: 14,324 rows updated to the current rules.

## Benchmark pages (live sitemap, before → after)

1,832 → 1,857 publishing pages: **+40 unlocked, −15 now below the gate**.

Unlocked (40): 11 new family pages; role×country — Project Manager (DE, NL, PL,
ES, UK), SRE (DE, ES, UK), Solutions Architect (FR, DE, UK), Sales Manager (AT,
DE, UK), IT Support (DE), Growth (DE), Fraud & Risk (UK), Supply Chain (DE);
role×level — Project Manager junior/senior/staff, SRE senior/staff, Solutions
Architect senior/staff, Sales Manager senior/director, IT Support senior, Fraud
& Risk senior.

Lost (15, now gated + noindexed, auto-return if they clear 8 again): BizOps
(4 ads left after RevOps split out); Operations — London, France, Italy, Poland,
junior; DevOps/Platform — Lisbon, France, Ireland, Netherlands; Solutions
Engineer — Poland, junior; Marketing — France; Performance Marketing — staff;
Data Engineer — Italy (unrelated to this change; ordinary data churn between
the two sitemap snapshots).
