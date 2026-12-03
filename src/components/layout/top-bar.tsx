import { Bell, CalendarDays } from "lucide-react";
import { connection } from "next/server";
import { Suspense } from "react";
import { formatDate } from "@/lib/format";

async function TodayLabel() {
  // Current date differs per request; defer to request time (cacheComponents).
  await connection();
  return <>{formatDate(new Date())}</>;
}

type TopBarProps = {
  /** Short highlight for today, shown in the lime segment (e.g. "3 booking · 2 tagihan jatuh tempo"). */
  todayHighlight?: string;
};

/** Logo, dark pill with today's info, then notification and avatar buttons. */
export function TopBar({ todayHighlight }: TopBarProps) {
  return (
    <div className="flex items-center gap-3">
      <span className="hidden shrink-0 items-center gap-2 md:inline-flex">
        <span
          aria-hidden
          className="inline-flex size-9 items-center justify-center rounded-full bg-surface-dark text-xs font-extrabold text-accent"
        >
          AG
        </span>
        <span className="text-base font-bold tracking-tight">Alkhaa Group</span>
      </span>

      <div className="flex min-w-0 flex-1 items-center gap-2 rounded-chip bg-surface-dark p-1.5 pl-5 text-white">
        <span className="hidden shrink-0 text-sm font-medium sm:inline">Hari ini</span>
        <span className="hidden h-5 w-px bg-white/20 sm:inline" aria-hidden />
        <span className="inline-flex shrink-0 items-center gap-2 text-sm text-white/70">
          <CalendarDays className="size-4" aria-hidden />
          <Suspense fallback={<span>…</span>}>
            <TodayLabel />
          </Suspense>
        </span>
        {todayHighlight && (
          <span className="ml-auto min-w-0 truncate rounded-chip bg-accent px-4 py-2 text-sm font-medium text-accent-ink sm:ml-2 sm:flex-1">
            {todayHighlight}
          </span>
        )}
      </div>

      <button
        type="button"
        aria-label="Notifikasi"
        title="Notifikasi"
        className="relative inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-surface hover:bg-white/70"
      >
        <Bell className="size-5" aria-hidden />
        <span aria-hidden className="absolute right-3 top-2.5 size-2 rounded-full bg-danger" />
      </button>
      {/* Placeholder avatar until login (Tahap 1). */}
      <span
        role="img"
        aria-label="Pengguna: Super Admin"
        className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-surface-dark text-sm font-bold text-white"
      >
        SA
      </span>
    </div>
  );
}
