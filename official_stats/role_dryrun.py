#!/usr/bin/env python3
"""READ-ONLY dry run: re-apply pipeline.classify_role to every active posting
and report, on MEDIAN-ELIGIBLE ads, the new family sizes, Other's share
before/after, and the role-level / role-place pages that would publish."""
import sys, os, json, collections
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import role_candidates as RC  # noqa: E402  (sibling module)
from pipeline import classify_role  # noqa: E402

NEW = ["Project Manager", "Program Manager", "Site Reliability Engineer", "Solutions Architect", "IT Support",
       "Revenue Operations", "Sales Manager", "Growth", "Fraud & Risk", "Supply Chain & Logistics", "Procurement"]
rows = RC.fetch()
elig = [r for r in rows if RC.eligible(r)]
before = collections.Counter(r["role_family"] for r in elig)
after = collections.Counter(classify_role(r["title"]) for r in elig)
moved = sum(1 for r in rows if classify_role(r["title"]) != r["role_family"])
print(f"active {len(rows)}  eligible {len(elig)}  rows whose family changes: {moved}")
print(f"Other: {before['Other']} ({before['Other']/len(elig):.1%}) -> {after['Other']} ({after['Other']/len(elig):.1%})")
for f in NEW:
    src = collections.Counter(r["role_family"] for r in elig if classify_role(r["title"]) == f)
    print(f"  {f:26} eligible={after[f]:4}  from {src.most_common(4)}")
print("neighbours:", {k: f"{before[k]}->{after[k]}" for k in ["Operations","Solutions Engineer","IT/SysAdmin","DevOps/Platform","Account Executive","BizOps","Marketing","Compliance","Health & Safety"]})
json.dump({"before": before, "after": after}, open(sys.argv[1], "w"))
