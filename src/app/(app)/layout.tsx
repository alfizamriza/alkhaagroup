import { Suspense } from "react";
import { Sidebar } from "@/components/layout/sidebar";
import { TodayHighlight } from "@/components/layout/today-highlight";
import { TopBar } from "@/components/layout/top-bar";
import { requireRole } from "@/lib/auth/session";
import { ROLE_LABEL } from "@/lib/auth/roles";

// Logged-in area. Every page here also checks its own role with requireRole().
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh p-2 sm:p-4">
      <div className="mx-auto flex min-h-[calc(100dvh-1rem)] max-w-[1440px] gap-4 rounded-[32px] bg-bg p-3 pb-24 sm:min-h-[calc(100dvh-2rem)] sm:p-5 md:pb-5">
        <Suspense fallback={<ShellFallback />}>
          <Shell>{children}</Shell>
        </Suspense>
      </div>
    </div>
  );
}

async function Shell({ children }: { children: React.ReactNode }) {
  const profile = await requireRole();
  return (
    <>
      <Sidebar role={profile.role} />
      <div className="flex min-w-0 flex-1 flex-col gap-6">
        <TopBar
          user={{ name: profile.fullName, roleLabel: ROLE_LABEL[profile.role], email: profile.email }}
          // Counts from the database, per role; streamed so the page does not wait for them.
          todayHighlight={
            <Suspense fallback="…">
              <TodayHighlight role={profile.role} />
            </Suspense>
          }
        />
        <main className="flex-1">{children}</main>
      </div>
    </>
  );
}

function ShellFallback() {
  return (
    <div className="flex flex-1 animate-pulse flex-col gap-6" aria-busy="true">
      <div className="h-14 rounded-chip bg-surface" />
      <div className="h-10 w-56 rounded-chip bg-surface" />
      <div className="h-64 rounded-card bg-surface" />
      <span className="sr-only">Memuat…</span>
    </div>
  );
}
