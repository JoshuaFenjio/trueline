// Neutral one-line descriptions per role family. No salary claims — those come
// from live data on the page. Keyed by our roleFamily taxonomy; falls back to a
// generic line for anything unmapped.
export const ROLE_BLURBS: Record<string, string> = {
  "Software Engineer": "Designs, builds and ships software across the stack.",
  Backend: "Builds server-side services, APIs and data layers.",
  Frontend: "Builds the user-facing web interface and client logic.",
  Mobile: "Builds native and cross-platform mobile applications.",
  "DevOps/Platform": "Runs infrastructure, CI/CD and internal developer platforms.",
  "Data Engineer": "Builds and maintains data pipelines and warehouses.",
  "Data Scientist": "Models data to answer product and business questions.",
  "Data Analyst": "Turns raw data into reporting, dashboards and insight.",
  "ML/AI Engineer": "Builds and deploys machine-learning and AI systems.",
  "Security Engineer": "Protects systems, data and users from threats.",
  "Engineering Manager": "Leads and grows teams of engineers.",
  "QA/Test": "Assures software quality through testing and automation.",
  "Product Manager": "Owns product direction, roadmap and delivery.",
  "Product Marketing": "Positions the product, drives launches and messaging.",
  Designer: "Shapes product experience, interface and visual design.",
  "Research Scientist": "Advances the state of the art through applied research.",
  "SecOps": "Detects, investigates and responds to security threats.",
  "Hardware/Embedded": "Designs hardware, firmware and embedded systems.",
  "Solutions Engineer": "Wins technical deals through pre-sales and solutioning.",
  // Go-to-market
  "Account Executive": "Wins new customers and closes revenue.",
  "Account Manager": "Grows and retains existing customer accounts.",
  "SDR/BDR": "Prospects and qualifies new sales pipeline.",
  "BizDev/Partnerships": "Builds partnerships and channel-driven growth.",
  Marketing: "Drives demand and go-to-market.",
  Content: "Creates content, copy and editorial across channels.",
  Brand: "Shapes brand, communications, community and events.",
  "Performance Marketing": "Runs paid acquisition, SEO and growth channels.",
  "Customer Success": "Keeps customers onboarded, retained and growing.",
  Support: "Resolves customer issues and technical questions.",
  // Operations
  Operations: "Keeps the business running across teams and processes.",
  "Project Manager": "Plans and delivers projects on scope, time and budget.",
  "Program Manager": "Coordinates related projects and teams toward one outcome, incl. technical programs.",
  "Site Reliability Engineer": "Keeps production systems reliable, observable and fast to recover.",
  "Solutions Architect": "Designs the technical solution a customer or programme will build on.",
  "IT Support": "Resolves end-user IT issues on the service desk and in the field.",
  "Revenue Operations": "Runs the systems, data and process behind sales and revenue.",
  "Sales Manager": "Leads sales targets and teams, from regional manager to head of sales.",
  Growth: "Drives user and revenue growth through experiments across the funnel.",
  "Fraud & Risk": "Detects fraud and assesses credit, operational and financial risk.",
  "Supply Chain & Logistics": "Plans and moves supply, inventory and logistics end to end.",
  Procurement: "Sources suppliers and negotiates what the business buys.",
  BizOps: "Runs revenue, sales and business operations.",
  Strategy: "Drives strategy, chief-of-staff and corporate development.",
  Consultant: "Advises clients and implements solutions.",
  "Office/EA": "Runs the workplace and supports leadership.",
  // Finance
  Finance: "Manages budgeting, reporting and financial planning.",
  "FP&A": "Owns financial planning, forecasting and analysis.",
  Accounting: "Handles the books, controls, tax and audit.",
  Payroll: "Runs payroll and employee compensation operations.",
  // Legal / people
  Legal: "Handles contracts and legal risk.",
  Compliance: "Manages regulatory, risk and financial-crime controls.",
  "People/HR": "Develops and supports the workforce.",
  "Recruiter/TA": "Sources and hires talent across the business.",
  // Non-tech clusters (named for honesty; often commission/hourly pay).
  "Real Estate": "Sells, lets and manages property.",
  Healthcare: "Delivers clinical and patient care.",
  "Skilled Trades": "Installs, maintains and repairs on site.",
  Retail: "Runs the shop floor, stock and store.",
};

export function roleBlurb(role: string): string {
  return ROLE_BLURBS[role] ?? "Advertised roles in this family across European employers.";
}

// A representative icon name (from components/icons) per family.
export function roleIconName(role: string): string {
  const map: Record<string, string> = {
    "Software Engineer": "code", Backend: "code", Frontend: "code", Mobile: "code",
    "DevOps/Platform": "refresh", "Data Engineer": "layers", "Data Scientist": "bars",
    "Data Analyst": "bars", "ML/AI Engineer": "spark", "Research Scientist": "spark",
    "Security Engineer": "shield", SecOps: "shield", "Hardware/Embedded": "layers",
    "Engineering Manager": "users", "QA/Test": "check", "Product Manager": "target",
    "Product Marketing": "target", Designer: "spark", "Solutions Engineer": "code",
    // Go-to-market
    "Account Executive": "trending", "Account Manager": "users", "SDR/BDR": "trending",
    "BizDev/Partnerships": "trending", Marketing: "trending", Content: "doc",
    Brand: "spark", "Performance Marketing": "trending",
    "Customer Success": "users", Support: "users",
    // Operations
    Operations: "refresh", BizOps: "refresh", "Revenue Operations": "refresh", "Project Manager": "target",
    "Program Manager": "target", "Site Reliability Engineer": "code", "Solutions Architect": "code",
    "IT Support": "users", "Sales Manager": "trending", Growth: "trending", "Fraud & Risk": "shield",
    "Supply Chain & Logistics": "globe", Procurement: "briefcase", Strategy: "target", Consultant: "briefcase",
    "Office/EA": "building",
    // Finance
    Finance: "bars", "FP&A": "bars", Accounting: "bars", Payroll: "bars",
    // Legal / people
    Legal: "scale", Compliance: "shield", "People/HR": "users", "Recruiter/TA": "users",
    "Real Estate": "building", Healthcare: "users", "Skilled Trades": "layers", Retail: "building",
  };
  return map[role] ?? "briefcase";
}
