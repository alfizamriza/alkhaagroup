"use client";

import { LogOut } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { logout } from "@/lib/auth/actions";

type UserMenuProps = { name: string; roleLabel: string; email: string | null };

function initials(name: string) {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

/** Avatar button with a small popover: name, role, logout. */
export function UserMenu({ name, roleLabel, email }: UserMenuProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={`Menu pengguna: ${name}`}
        className="inline-flex size-11 items-center justify-center rounded-full bg-surface-dark text-sm font-bold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
      >
        {initials(name)}
      </button>
      {open && (
        <div
          role="menu"
          className="absolute right-0 top-full z-30 mt-2 w-64 rounded-card bg-surface-dark p-2 text-white"
        >
          <div className="px-3 py-2">
            <p className="truncate text-sm font-semibold">{name}</p>
            <p className="truncate text-xs text-white/60">{email ?? roleLabel}</p>
            <span className="mt-2 inline-flex rounded-chip bg-accent px-2.5 py-1 text-xs font-semibold text-accent-ink">
              {roleLabel}
            </span>
          </div>
          <form action={logout}>
            <button
              type="submit"
              role="menuitem"
              className="flex min-h-11 w-full items-center gap-2 rounded-chip px-3 text-sm hover:bg-white/10"
            >
              <LogOut className="size-4" aria-hidden />
              Keluar
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
