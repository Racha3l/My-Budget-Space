import { BottomNav } from "@/components/BottomNav";
import { SyncBar } from "@/components/SyncBar";

// Signed-out visitors are redirected by src/proxy.ts, and every page also
// checks the user with requireUser() before reading any data.
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="app-shell">
      <main className="content">
        <SyncBar />
        {children}
      </main>
      <BottomNav />
    </div>
  );
}
