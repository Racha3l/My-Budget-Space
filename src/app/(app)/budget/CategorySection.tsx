"use client";

import { useState } from "react";
import { CategoryGroupList, type BudgetGroupView, type CategoryView } from "./BudgetView";
import { CategorySheet } from "./CategorySheet";

/** A list of category groups that opens the category sheet when tapped. */
export function CategorySection(props: {
  groups: BudgetGroupView[];
  all: CategoryView[];
  periodKey: string;
  readyToAssign: number;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const open = props.all.find((c) => c.id === openId) ?? null;
  return (
    <>
      <CategoryGroupList groups={props.groups} onOpen={setOpenId} />
      {open && (
        <CategorySheet
          key={open.id}
          periodKey={props.periodKey}
          category={open}
          all={props.all}
          readyToAssign={props.readyToAssign}
          onClose={() => setOpenId(null)}
          onOpen={setOpenId}
        />
      )}
    </>
  );
}
