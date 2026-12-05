"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { canAccess, type Role } from "@/lib/auth/roles";
import { cx } from "@/lib/cx";
import { NAV_ITEMS } from "./nav-items";

const itemBase =
  "inline-flex size-12 items-center justify-center rounded-full transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";

function NavLinks({ role }: { role: Role }) {
  const pathname = usePathname();
  return NAV_ITEMS.filter((item) => canAccess(role, item.match)).map(
    ({ href, match, label, icon: Icon, ready }) => {
    const active = pathname === match || pathname.startsWith(`${match}/`);
    if (!ready) {
      return (
        <span
          key={href}
          aria-disabled
          title={`${label} (segera hadir)`}
          className={cx(itemBase, "cursor-not-allowed text-muted/60")}
        >
          <Icon className="size-5" aria-hidden />
          <span className="sr-only">{label} (segera hadir)</span>
        </span>
      );
    }
    return (
      <Link
        key={href}
        href={href}
        title={label}
        aria-current={active ? "page" : undefined}
        className={cx(
          itemBase,
          active ? "bg-surface-dark text-white" : "text-ink hover:bg-surface",
        )}
      >
        <Icon className="size-5" aria-hidden />
        <span className="sr-only">{label}</span>
      </Link>
    );
    },
  );
}

/** Icon-only sidebar on md+, bottom bar on mobile. Shows only menus the role may open. */
export function Sidebar({ role }: { role: Role }) {
  return (
    <>
      <nav
        aria-label="Menu utama"
        className="hidden shrink-0 flex-col items-center gap-2 pt-20 md:flex"
      >
        <NavLinks role={role} />
      </nav>

      <nav
        aria-label="Menu utama"
        className="fixed inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-20 flex items-center justify-around rounded-chip bg-surface px-2 py-2 shadow-[0_4px_24px_rgba(0,0,0,0.08)] md:hidden"
      >
        <NavLinks role={role} />
      </nav>
    </>
  );
}
