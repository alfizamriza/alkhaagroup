import Link from "next/link";
import type { Role } from "@/lib/auth/roles";
import { cx } from "@/lib/cx";

const TABS = [
  { href: "/barber/kasir", label: "Kasir", roles: ["super_admin", "kasir_barber"] },
  { href: "/barber/booking", label: "Booking", roles: ["super_admin", "kasir_barber"] },
  { href: "/barber/pelanggan", label: "Pelanggan", roles: ["super_admin", "kasir_barber"] },
  { href: "/barber/pengeluaran", label: "Pengeluaran", roles: ["super_admin", "kasir_barber"] },
  { href: "/barber/galeri", label: "Galeri", roles: ["super_admin", "kasir_barber"] },
  { href: "/barber/transaksi", label: "Semua Transaksi", roles: ["super_admin"] },
] as const;

/** Sub navigation inside Barber. Only rendered when the role sees more than one tab. */
export function BarberTabs({ role, current }: { role: Role; current: string }) {
  const tabs = TABS.filter((t) => (t.roles as readonly Role[]).includes(role));
  if (tabs.length < 2) return null;
  return (
    <nav aria-label="Menu barber" className="flex gap-2 overflow-x-auto">
      {tabs.map((t) => (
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
