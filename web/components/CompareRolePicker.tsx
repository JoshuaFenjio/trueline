"use client";
import { useMemo } from "react";
import { useProgressRouter } from "@/components/RouteProgress";
import { Combobox } from "./Combobox";
import { familyLabel, roleOptions } from "@/lib/roleNames";
import { slugify } from "@/lib/format";

// Role selector on /compare. Drives ?role=<slug> so "Wise vs Monzo for Data
// Engineer" is a shareable, server-rendered link.
export function CompareRolePicker({ roles, role, companies }: { roles: string[]; role: string | null; companies: string[] }) {
  const router = useProgressRouter();
  const options = useMemo(() => roleOptions(roles), [roles]);
  return (
    <Combobox
      options={options}
      value={role ?? ""}
      onChange={(v) => {
        const q = new URLSearchParams({ companies: companies.join(",") });
        if (v) q.set("role", slugify(v));
        router.push(`/compare?${q.toString().replace(/%2C/g, ",")}#by-role`, { scroll: false });
      }}
      labelOf={familyLabel}
      placeholder="Pick a role…"
      clearValue=""
      ariaLabel="Role"
      limit={Infinity}
      className="w-full sm:w-64"
      inputClassName="filter-pill w-full"
    />
  );
}
