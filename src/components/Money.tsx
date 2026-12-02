import { formatMilliunits } from "@/lib/money";

export function Money({ value, colour = false }: { value: number; colour?: boolean }) {
  const cls = colour ? (value < 0 ? "money neg" : value > 0 ? "money pos" : "money zero") : "money";
  return <span className={cls}>{formatMilliunits(value)}</span>;
}
