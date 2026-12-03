"use client";

import { useRouter } from "next/navigation";

export function ReportFilters(props: {
  period: string;
  category: string;
  months: number;
  groups: { name: string; categories: { id: string; name: string }[] }[];
}) {
  const router = useRouter();
  const go = (patch: Partial<{ category: string; months: number }>) => {
    const p = new URLSearchParams();
    p.set("period", props.period);
    const category = patch.category ?? props.category;
    if (category) p.set("category", category);
    p.set("months", String(patch.months ?? props.months));
    router.replace(`/reports?${p}`, { scroll: false });
  };
  return (
    <div className="report-filters">
      <select aria-label="Category" value={props.category} onChange={(e) => go({ category: e.target.value })}>
        <option value="">All spending</option>
        <option value="uncategorised">Uncategorised</option>
        {props.groups.map((g) => (
          <optgroup key={g.name} label={g.name}>
            {g.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </optgroup>
        ))}
      </select>
      <div className="segmented" role="group" aria-label="How far back">
        {[6, 12].map((m) => (
          <button key={m} type="button" aria-pressed={props.months === m} className={props.months === m ? "on" : ""} onClick={() => go({ months: m })}>
            {m} periods
          </button>
        ))}
      </div>
    </div>
  );
}
