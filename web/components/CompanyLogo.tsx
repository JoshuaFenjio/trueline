"use client";
import { useState } from "react";
import { companyMeta } from "@/lib/companyMeta";
import { slugify } from "@/lib/format";

// Company logo: manual override (meta.logo — local /logos/*), else the
// company's own-domain icon via /logo/<slug> (verified to load in a browser by
// logo_sweep_v3.py + logo_verify_browser.mjs; 404 when we have none), else a
// letter-mark. No third-party favicon service and no guessed domain: a wrong
// logo is worse than none.
export function CompanyLogo({
  name, size = 32, rounded = "rounded-md", className = "",
}: { name: string; size?: number; rounded?: string; className?: string }) {
  const meta = companyMeta(name);
  const [step, setStep] = useState(0);
  const sources: string[] = [];
  if (meta.logo) sources.push(meta.logo);
  sources.push(`/logo/${slugify(name)}`);
  const box = `flex shrink-0 items-center justify-center overflow-hidden ${rounded} ${className}`;
  const style = { width: size, height: size } as const;

  if (step >= sources.length) {
    return (
      <span className={box} style={{ ...style, background: "var(--surface-3)", color: "var(--ink-muted)", fontSize: Math.round(size * 0.42), fontWeight: 600 }}>
        {name.charAt(0)}
      </span>
    );
  }
  return (
    <span className={box} style={{ ...style, background: "#fff", border: "1px solid var(--border)" }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={sources[step]}
        alt=""
        width={size} height={size}
        loading="lazy"
        onError={() => setStep((s) => s + 1)}
        style={{ width: size, height: size, objectFit: "contain" }}
      />
    </span>
  );
}
