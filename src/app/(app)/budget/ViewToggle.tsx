import Link from "next/link";

export function ViewToggle({ view }: { view: "period" | "week" }) {
  return (
    <nav className="segmented view-toggle" aria-label="Budget view">
      <Link href="/budget" className={view === "period" ? "on" : ""} aria-current={view === "period" ? "page" : undefined}>Pay period</Link>
      <Link href="/budget?view=week" className={view === "week" ? "on" : ""} aria-current={view === "week" ? "page" : undefined}>This week</Link>
    </nav>
  );
}
