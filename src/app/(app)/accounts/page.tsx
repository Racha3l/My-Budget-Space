import Link from "next/link";
import { Money } from "@/components/Money";
import { ACCOUNT_TYPE_LABELS, getAccounts, type AccountRow } from "@/lib/data";
import { requireUser } from "@/lib/supabase/server";

export const metadata = { title: "Accounts" };

function Group({ title, accounts }: { title: string; accounts: AccountRow[] }) {
  if (accounts.length === 0) return null;
  const total = accounts.reduce((n, a) => n + a.balance, 0);
  return (
    <>
      <h2 className="section-title split-row">
        <span>{title}</span>
        <Money value={total} colour />
      </h2>
      <ul className="card list">
        {accounts.map((a) => (
          <li key={a.id}>
            <Link href={`/accounts/${a.id}`} className="row-link">
              <span>
                {a.name}
                <span className="muted small block">{ACCOUNT_TYPE_LABELS[a.type] ?? a.type}</span>
              </span>
              <Money value={a.balance} colour />
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

export default async function AccountsPage() {
  const { supabase } = await requireUser();
  const accounts = await getAccounts(supabase);
  const open = accounts.filter((a) => !a.closed);
  return (
    <>
      <header className="page-header">
        <h1>Accounts</h1>
      </header>
      <ul className="card list">
        <li>
          <Link href="/accounts/all" className="row-link">
            <span>All transactions</span>
            <span className="muted">→</span>
          </Link>
        </li>
      </ul>
      <Group title="Budget" accounts={open.filter((a) => a.on_budget)} />
      <Group title="Tracking" accounts={open.filter((a) => !a.on_budget)} />
      <Group title="Closed" accounts={accounts.filter((a) => a.closed)} />
    </>
  );
}
