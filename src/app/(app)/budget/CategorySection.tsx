"use client";

import { useState } from "react";
import { ActivityToggle, CategoryGroupList, type BudgetGroupView, type CategoryView } from "./BudgetView";
import { CategorySheet } from "./CategorySheet";
import { BillActionButton } from "./BillEditor";
import { setCategoryHome } from "./actions";

/** A list of category groups that opens the category sheet when tapped. */
export function CategorySection(props: {
  groups: BudgetGroupView[];
  all: CategoryView[];
  periodKey: string;
  readyToAssign: number;
  /** Adds a Remove button that moves the category back to Month. */
  removeFromBills?: boolean;
  showActivity: boolean;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [showActivity, setShowActivity] = useState(props.showActivity);
  const open = props.all.find((c) => c.id === openId) ?? null;
  return (
    <>
      <ActivityToggle show={showActivity} onChange={setShowActivity} />
      <CategoryGroupList
        groups={props.groups}
        onOpen={setOpenId}
        showActivity={showActivity}
        rowExtra={props.removeFromBills
          ? (c) => <BillActionButton label="✕" className="icon-x" title="Remove from Bills" ariaLabel={`Remove ${c.name} from Bills`} action={() => setCategoryHome(c.id, "period")} />
          : undefined}
      />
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
