"use client";

import { useState } from "react";
import Link from "next/link";
import { formatMilliunits } from "@/lib/money";

export interface Column { key: string; label: string; range: string; value: number; href: string }

/** Axis top: four clean steps (1, 2, 2.5 or 5 × a power of ten) that fit the tallest column. */
function niceMax(v: number) {
  if (v <= 0) return 100_000;
  const raw = v / 1000 / 4;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].find((s) => s * pow >= raw)! * pow;
  return Math.round(step * 4 * 1000);
}
const tick = (m: number) => {
  const p = m / 1000;
  return p >= 10_000 ? `£${p / 1000}K` : `£${p.toLocaleString("en-GB", { maximumFractionDigits: 2 })}`;
};

/** Spending per pay period: one series, the selected period emphasised, the rest grey. */
export function SpendingColumns({ columns, selected, average }: { columns: Column[]; selected: string; average: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 340, H = 190, L = 44, R = 8, T = 12, B = 24;
  const max = niceMax(Math.max(...columns.map((c) => c.value), 0));
  const y = (v: number) => T + (H - T - B) * (1 - Math.max(0, v) / max);
  const band = (W - L - R) / columns.length;
  const bw = Math.min(24, band - 4);
  const ticks = [0, 1, 2, 3, 4].map((i) => (max / 4) * i);
  const shown = hover ?? columns.findIndex((c) => c.key === selected);
  const s = shown >= 0 ? columns[shown] : null;

  return (
    <div className="viz" onMouseLeave={() => setHover(null)}>
      <p className="viz-readout" aria-live="polite">
        {s ? <><strong>{formatMilliunits(s.value)}</strong> <span className="muted">· {s.range}</span></> : " "}
      </p>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Spending per pay period. The table below has the figures.">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} className={t === 0 ? "viz-base" : "viz-grid"} />
            <text x={L - 6} y={y(t)} dy="0.32em" textAnchor="end" className="viz-tick">{tick(t)}</text>
          </g>
        ))}
        {average > 0 && (
          <g>
            <line x1={L} x2={W - R} y1={y(average)} y2={y(average)} className="viz-avg" />
          </g>
        )}
        {columns.map((c, i) => {
          const x = L + band * i + (band - bw) / 2;
          const top = y(c.value);
          const h = Math.max(0, y(0) - top);
          const r = Math.min(4, h);
          const active = c.key === selected;
          return (
            <Link key={c.key} href={c.href} scroll={false} aria-label={`${c.range}: ${formatMilliunits(c.value)}`}
              onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} onBlur={() => setHover(null)}>
              {/* Hit target: the whole band, taller than the mark. */}
              <rect x={L + band * i} y={T} width={band} height={H - T - B + 4} fill="transparent" />
              {h > 0 && (
                <path
                  className={active ? "viz-bar-on" : hover === i ? "viz-bar-hover" : "viz-bar-off"}
                  d={`M${x},${y(0)} V${top + r} Q${x},${top} ${x + r},${top} H${x + bw - r} Q${x + bw},${top} ${x + bw},${top + r} V${y(0)} Z`}
                />
              )}
              <text x={x + bw / 2} y={H - 8} textAnchor="middle" className={active ? "viz-tick viz-tick-on" : "viz-tick"}>{c.label}</text>
            </Link>
          );
        })}
      </svg>
      {average > 0 && <p className="muted small viz-note"><span className="viz-key-avg" aria-hidden /> Average {formatMilliunits(average)} a pay period</p>}
    </div>
  );
}
