import Link from "next/link";
import { cx } from "@/lib/cx";

const TABS = [
  { href: "/kost", label: "Denah" },
  { href: "/kost/tagihan", label: "Tagihan" },
  { href: "/kost/pengeluaran", label: "Pengeluaran" },
  { href: "/kost/galeri", label: "Galeri" },
] as const;

/** Sub navigation inside Kost (Super Admin and Admin Kost see the same tabs). */
export function KostTabs({ current }: { current: (typeof TABS)[number]["href"] }) {
  return (
    <nav aria-label="Menu kost" className="flex gap-2 overflow-x-auto">
      {TABS.map((t) => (
        <Link
          key={t.href}
          href={t.href}
          aria-current={t.href === current ? "page" : undefined}
          className={cx(
            "inline-flex min-h-11 shrink-0 items-center rounded-chip px-4 text-sm font-medium transition",
            t.href === current ? "bg-surface-dark text-white" : "bg-surface hover:bg-white/70",
          )}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
