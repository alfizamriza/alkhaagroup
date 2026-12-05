import { CalendarDays } from "lucide-react";
import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { formatDate } from "@/lib/format";
import { UserMenu } from "./user-menu";

async function TodayLabel() {
  // Current date differs per request; defer to request time (cacheComponents).
  await connection();
  return <>{formatDate(new Date())}</>;
}

type TopBarProps = {
  user: { name: string; roleLabel: string; email: string | null };
  /** Short highlight for today, shown in the lime segment (e.g. "3 booking · 2 tagihan jatuh tempo"). */
  todayHighlight?: ReactNode;
  /** "Perlu ditindak" bell (streamed by the layout). */
  actionBell?: ReactNode;
};

/** Logo, dark pill with today's info, then the "perlu ditindak" bell and the avatar button. */
export function TopBar({ user, todayHighlight, actionBell }: TopBarProps) {
  return (
    <div className="flex items-center gap-3">
      <span className="hidden shrink-0 items-center gap-2 md:inline-flex">
        {/* eslint-disable-next-line @next/next/no-img-element -- tiny static app icon */}
        <img src="/icons/icon-192.png" alt="" width={36} height={36} className="size-9 rounded-[10px]" />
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

      {actionBell}
      <UserMenu name={user.name} roleLabel={user.roleLabel} email={user.email} />
    </div>
  );
}
