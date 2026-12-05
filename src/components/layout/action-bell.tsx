"use client";

import { Bell, ChevronRight, Loader2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import type { ActionItemsResult } from "@/lib/action-items";
import { cx } from "@/lib/cx";
import { refreshActionItems } from "./action-items-actions";

const dot = { ok: "bg-ok", warn: "bg-warn", danger: "bg-danger", neutral: "bg-neutral" } as const;

/** Bell with the "perlu ditindak" count; the popover lists each item with a link to its page. */
export function ActionBell({ initial }: { initial: ActionItemsResult | null }) {
  const [data, setData] = useState(initial);
  // New counts from the server (a revalidated render) replace the local copy.
  const [seen, setSeen] = useState(initial);
  if (initial !== seen) {
    setSeen(initial);
    setData(initial);
  }
  const [open, setOpen] = useState(false);
  const [loading, startLoading] = useTransition();
  const ref = useRef<HTMLDivElement>(null);
  const total = data?.items.reduce((s, i) => s + i.count, 0) ?? 0;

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

  function toggle() {
    const next = !open;
    setOpen(next);
    if (next) {
      startLoading(async () => {
        try {
          setData(await refreshActionItems());
        } catch {
          setData((d) => (d ? { ...d, failed: true } : { items: [], failed: true }));
        }
      });
    }
  }

  return (
    <div ref={ref} className="relative shrink-0">
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={total ? `Perlu ditindak: ${total}` : "Perlu ditindak: tidak ada"}
        title="Perlu ditindak"
        className="relative inline-flex size-11 items-center justify-center rounded-full bg-surface hover:bg-white/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
      >
        <Bell className="size-5" aria-hidden />
        {total > 0 && (
          <span
            aria-hidden
            className="absolute -right-0.5 -top-0.5 inline-flex min-w-5 items-center justify-center rounded-chip bg-danger px-1.5 text-[11px] font-bold leading-5 text-white tabular-nums"
          >
            {total > 99 ? "99+" : total}
          </span>
        )}
      </button>
      {open && (
        <div
          role="dialog"
          aria-label="Perlu ditindak"
          className="fixed inset-x-3 top-[calc(5rem+env(safe-area-inset-top))] z-30 rounded-card bg-surface-dark p-2 text-white sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-[22rem]"
        >
          <p className="flex items-center justify-between px-3 py-2 text-sm font-semibold">
            Perlu ditindak
            {loading && <Loader2 className="size-4 animate-spin text-white/60" aria-label="Memuat" />}
          </p>
          {data && data.items.length > 0 ? (
            <ul className="flex flex-col gap-1">
              {data.items.map((item) => (
                <li key={item.key}>
                  <Link
                    href={item.href}
                    onClick={() => setOpen(false)}
                    className="flex min-h-12 items-center gap-3 rounded-[18px] px-3 py-2 text-sm hover:bg-white/10"
                  >
                    <span aria-hidden className={cx("size-2 shrink-0 rounded-full", dot[item.tone])} />
                    <span className="min-w-0 flex-1">{item.label}</span>
                    <span className="shrink-0 font-semibold tabular-nums">{item.count}</span>
                    <ChevronRight className="size-4 shrink-0 text-white/50" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            !loading && !data?.failed && <p className="px-3 pb-3 text-sm text-white/60">Tidak ada yang perlu ditindak.</p>
          )}
          {data?.failed && <p role="alert" className="px-3 pb-3 text-xs text-white/60">Sebagian data gagal dimuat. Tutup lalu buka lagi.</p>}
        </div>
      )}
    </div>
  );
}
