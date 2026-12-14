// Display names for role families.
//
// The STORED family key (and therefore every slug and URL) is unchanged — this
// is presentation only. Several stored keys read as a department rather than a
// job ("Backend", "Mobile"), which made role pages look like org charts. Each
// rename below turns the key into something a person would call themselves,
// without implying a seniority the family doesn't carry ("Backend Engineer",
// never "Senior Backend Engineer").
//
// Families that genuinely ARE a group of roles (Operations, Finance, Marketing…)
// keep their name and are marked as groups instead: in search suggestions they
// render with a "— role family" suffix so they can never be mistaken for a job
// title. Everything is derived from these two tables — nothing is hand-written
// per page.

const FAMILY_LABEL: Record<string, string> = {
  Backend: "Backend Engineer",
  Frontend: "Frontend Engineer",
  Mobile: "Mobile Engineer",
  "DevOps/Platform": "DevOps / Platform Engineer",
  "QA/Test": "QA / Test Engineer",
  "Hardware/Embedded": "Hardware / Embedded Engineer",
  "IT/SysAdmin": "IT / Systems Administrator",
  SecOps: "Security Operations Engineer",
  "Recruiter/TA": "Recruiter / Talent Acquisition",
  "Office/EA": "Office Manager / EA",
  "SDR/BDR": "SDR / BDR",
  "Product Marketing": "Product Marketing Manager",
  "Performance Marketing": "Performance Marketing Manager",
  // Families added on the 2026-12 audit (see docs/role-families-2026-12.md).
  "IT Support": "IT Support Specialist",
  "Growth": "Growth Marketer",
  "Fraud & Risk": "Fraud & Risk Analyst",
  // Groups whose stored key is an abbreviation or reads awkwardly — expanded,
  // but still flagged as a group below.
  BizOps: "Business Operations",
  "People/HR": "People / HR",
  "BizDev/Partnerships": "Business Development & Partnerships",
  "Teaching/Education": "Teaching / Education",
};

// Families that describe a FUNCTION, not a job title. Never rendered as a role.
const GROUP_FAMILIES = new Set<string>([
  "Operations", "Marketing", "Finance", "Accounting", "Legal", "Compliance",
  "Strategy", "Content", "Brand", "Support", "Payroll", "Retail", "Healthcare",
  "Real Estate", "Skilled Trades", "Health & Safety", "BizOps", "People/HR",
  "FP&A", "BizDev/Partnerships", "Customer Success", "Teaching/Education", "Other",
  "Revenue Operations", "Supply Chain & Logistics", "Procurement",
]);

/** Display name for a stored role-family key. Slugs/URLs are unaffected. */
export function familyLabel(family: string | null | undefined): string {
  if (!family) return "";
  return FAMILY_LABEL[family] ?? family;
}

/** True when the family is a function/group rather than a job title. */
export function isGroupFamily(family: string | null | undefined): boolean {
  return !!family && GROUP_FAMILIES.has(family);
}

/**
 * Label for type-ahead / suggestion lists. Same as familyLabel: the user is
 * picking a role, so no "— role family" taxonomy suffix.
 */
export function familySuggestLabel(family: string | null | undefined): string {
  return family ? familyLabel(family) : "";
}

/**
 * Options for every role selector: alphabetical by the label people read.
 * "Other" is a bucket, not a role — dropped from pickers, or kept LAST where
 * someone may genuinely need it (the add-salary form).
 */
export function roleOptions(roles: string[], other: "drop" | "last" = "drop"): string[] {
  const named = roles.filter((r) => r && r !== "Other").sort((a, b) => familyLabel(a).localeCompare(familyLabel(b), "en"));
  return other === "last" && roles.includes("Other") ? [...named, "Other"] : named;
}

// ---------------------------------------------------------------------------
// Broad category per family — the grouping the roles hub browses by, and the
// chip shown on a role page. Presentation only, like the labels above.
// ---------------------------------------------------------------------------
export const FAMILY_CATEGORY: Record<string, string> = {
  "Software Engineer": "Engineering", Backend: "Engineering", Frontend: "Engineering", Mobile: "Engineering",
  "DevOps/Platform": "Engineering", "QA/Test": "Engineering", "Engineering Manager": "Engineering",
  "Security Engineer": "Engineering", SecOps: "Engineering", "Hardware/Embedded": "Engineering",
  "Solutions Engineer": "Engineering", "IT/SysAdmin": "Engineering",
  "Site Reliability Engineer": "Engineering", "Solutions Architect": "Engineering", "IT Support": "Engineering",
  "Data Engineer": "Data", "Data Scientist": "Data", "Data Analyst": "Data",
  "ML/AI Engineer": "Data", "Research Scientist": "Data",
  "Product Manager": "Product", "Product Marketing": "Product", Designer: "Design",
  "Account Executive": "Go-to-market", "Account Manager": "Go-to-market", "SDR/BDR": "Go-to-market",
  "BizDev/Partnerships": "Go-to-market", Marketing: "Go-to-market", Content: "Go-to-market",
  Brand: "Go-to-market", "Performance Marketing": "Go-to-market", "Customer Success": "Go-to-market",
  Support: "Go-to-market", "Sales Manager": "Go-to-market", Growth: "Go-to-market",
  Operations: "Operations", BizOps: "Operations", Strategy: "Operations", Consultant: "Operations",
  "Office/EA": "Operations", "Project Manager": "Operations", "Program Manager": "Operations",
  "Revenue Operations": "Operations", "Supply Chain & Logistics": "Operations", Procurement: "Operations",
  Finance: "Finance", "FP&A": "Finance", Accounting: "Finance", Payroll: "Finance", "Fraud & Risk": "Finance",
  Legal: "Legal & People", Compliance: "Legal & People", "People/HR": "Legal & People",
  "Recruiter/TA": "Legal & People",
  "Real Estate": "Other sectors", Healthcare: "Other sectors", "Skilled Trades": "Other sectors",
  Retail: "Other sectors", "Health & Safety": "Other sectors", "Teaching/Education": "Other sectors",
};

/** Display order for the category browse row. */
export const CATEGORY_ORDER = [
  "Engineering", "Data", "Product", "Design", "Go-to-market",
  "Operations", "Finance", "Legal & People", "Other sectors",
];

export function familyCategory(family: string): string {
  return FAMILY_CATEGORY[family] ?? "Other sectors";
}
