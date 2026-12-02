import { BottomNav } from "@/components/BottomNav";

// Signed-out visitors are redirected by src/proxy.ts, and every page also
// checks the user with requireUser() before reading any data.
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="app-shell">
      <main className="content">{children}</main>
      <BottomNav />
    </div>
  );
}
