import Link from "next/link";
import { requireUser } from "@/lib/supabase/server";
import { getCategoryTree } from "@/lib/budget/categories";
import { ImportButton } from "../ImportButton";
import { CategoryEditor } from "./CategoryEditor";

export const metadata = { title: "Edit categories" };

export default async function CategoriesPage() {
  const { supabase } = await requireUser();
  const { groups, categories } = await getCategoryTree(supabase);
  return (
    <>
      <header className="page-header">
        <Link href="/budget" className="back" aria-label="Back to budget">‹</Link>
        <h1>Edit categories</h1>
      </header>
      <CategoryEditor
        groups={groups.map((g) => ({
          ...g,
          categories: categories.filter((c) => c.group_id === g.id).map((c) => ({
            id: c.id, name: c.name, hidden: c.hidden, linked: Boolean(c.ynab_category_id),
          })),
        }))}
      />
      <section className="card pad stack top-gap">
        <p className="muted small">
          Added a category in YNAB? Copy any new ones across. Categories you create here
          only exist in this app; transactions you put in them keep their YNAB category.
        </p>
        <ImportButton label="Check YNAB for new categories" className="btn" />
      </section>
    </>
  );
}
