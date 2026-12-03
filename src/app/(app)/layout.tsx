import { Sidebar } from "@/components/layout/sidebar";
import { TopBar } from "@/components/layout/top-bar";

// Logged-in area. Auth guard and per-role menu arrive in Tahap 1.
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh p-2 sm:p-4">
      <div className="mx-auto flex min-h-[calc(100dvh-1rem)] max-w-[1440px] gap-4 rounded-[32px] bg-bg p-3 pb-24 sm:min-h-[calc(100dvh-2rem)] sm:p-5 md:pb-5">
        <Sidebar />
        <div className="flex min-w-0 flex-1 flex-col gap-6">
          {/* Sample highlight (Tahap 0). Real summary comes from the database in Tahap 5. */}
          <TopBar todayHighlight="3 booking · 3 tagihan belum lunas" />
          <main className="flex-1">{children}</main>
        </div>
      </div>
    </div>
  );
}
