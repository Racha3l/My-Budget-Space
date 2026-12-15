import { Suspense } from "react";
import { getSyncStatus } from "@/lib/data";
import { requireUser } from "@/lib/supabase/server";
import { SyncStatus } from "./SyncStatus";

async function SyncBarInner() {
  const { supabase } = await requireUser();
  const sync = await getSyncStatus(supabase);
  return <SyncStatus lastSyncedAt={sync.lastSyncedAt} lastError={sync.lastError} />;
}

/** "Synced … ago" and Sync now, at the top of every tab. */
export function SyncBar() {
  return (
    <Suspense fallback={<div className="sync" aria-hidden="true" />}>
      <SyncBarInner />
    </Suspense>
  );
}
