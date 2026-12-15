import Link from "next/link";

export function ViewToggle({ view }: { view: "period" | "week" | "bills" | "plan" }) {
  const tab = (v: typeof view, href: string, label: string) => (
    <Link href={href} className={view === v ? "on" : ""} aria-current={view === v ? "page" : undefined}>{label}</Link>
  );
  return (
    <nav className="segmented view-toggle" aria-label="Budget view">
      {tab("period", "/budget", "Pay period")}
      {tab("week", "/budget?view=week", "This week")}
      {tab("bills", "/budget?view=bills", "Bills")}
      {tab("plan", "/budget?view=plan", "Plan")}
    </nav>
  );
}
