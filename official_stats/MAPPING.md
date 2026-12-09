# Role family → official occupation mapping

Used only by the "Official statistics" context card (`web/lib/officialStats.ts`).
Official figures are **never** blended into any SalaryRadar median, gate,
ranking, Pay Score or structured data.

Rule: map a family only when the official occupation title names the same job.
Anything ambiguous stays unmapped and shows no card.

| Role family | ONS SOC 2020 (UK, ASHE 4-digit) | ISCO-08 major group (EU, SES) |
|---|---|---|
| Software Engineer | 2134 Programmers and software development professionals | 2 Professionals |
| Backend Engineer | 2134 | 2 |
| Frontend Engineer | 2134 | 2 |
| Mobile Engineer | 2134 | 2 |
| QA / Test Engineer | 2136 IT quality and testing professionals | 2 |
| Security Engineer | 2135 Cyber security professionals | 2 |
| Security Operations Engineer | 2135 | 2 |
| Data Analyst | 3544 Data analysts | unmapped (ISCO 2511 vs 3314 straddle major groups) |
| Account Executive | 3556 Sales accounts and business development managers | unmapped (1221 / 2433 / 3322) |
| Account Manager | 3556 | unmapped |
| Consultant | 2431 Management consultants and business analysts | 2 |

**Unmapped on purpose** (examples): Product Manager, Engineering Manager,
Designer, DevOps / Platform, Data Scientist, Data Engineer, ML/AI Engineer,
IT / Systems Administrator, Recruiter, every group family (Finance, Legal,
Operations, Marketing, …) and "Other". No SOC 2020 unit group or ISCO-08
major group corresponds to them cleanly enough.

## Sources and caveats

- **ONS ASHE Table 14.7a**, "Annual pay – Gross (£) – full-time employee jobs",
  UK, latest edition (2026 provisional). Median shown. Includes bonuses and
  overtime. ONS-suppressed cells (`x`) show no card.
- **Eurostat SES 2022, `earn_ses22_49`**, "Mean annual earnings by sex,
  occupation and economic activity". Sex = total, NACE B–S, gross earnings,
  EUR; enterprise size "Total", or "10+ employees" where a country publishes
  only that (labelled on the card). SES publishes occupation only at ISCO-08
  major-group level and annual earnings only as a **mean** — the card says so.
  Shown on role × country pages for EU/EEA countries; the UK uses ASHE.

Refresh: `./venv/bin/python -I official_stats/fetch_official.py`
