import { ArrowRight, CalendarClock, CalendarX2, Package, Scissors } from "lucide-react";
import Link from "next/link";
import { Card, SectionTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { StatNumber } from "@/components/ui/stat-number";
import { StatusDot } from "@/components/ui/status-dot";
import { BOOKING_STATUS } from "@/lib/booking";
import { cx } from "@/lib/cx";
import { formatRupiah, todayJakarta } from "@/lib/format";
import { CONTRACT_REMINDER_DAYS, INVOICE_STATUS, ROOM_STATUS, type InvoiceStatus } from "@/lib/kost";
import { dateLabel } from "@/lib/report-period";
import type { ContractReminder } from "../kost/invoice-data";
import type { LowStock, RoomCounts, TodayBooking, UnpaidSummary } from "./data";

const linkClass = "inline-flex min-h-11 items-center gap-1.5 rounded-chip px-4 text-sm font-semibold transition";

export function MoreLink({ href, children, inverted }: { href: string; children: string; inverted?: boolean }) {
  return (
    <Link href={href} className={cx(linkClass, inverted ? "bg-white/10 text-white hover:bg-white/20" : "bg-bg hover:bg-line")}>
      {children} <ArrowRight className="size-4" aria-hidden />
    </Link>
  );
}

export function RoomsCard({ rooms, href }: { rooms: RoomCounts; href: string }) {
  return (
    <Card className="flex flex-col gap-4">
      <SectionTitle action={<MoreLink href={href}>Denah</MoreLink>}>Kamar kost</SectionTitle>
      <StatNumber value={`${rooms.terisi}/${rooms.total}`} label="Kamar terisi" />
      <div className="flex flex-col gap-2">
        {(["terisi", "kosong", "perbaikan"] as const).map((s) => (
          <StatusDot key={s} tone={ROOM_STATUS[s].tone} label={`${rooms[s]} ${ROOM_STATUS[s].label}`} />
        ))}
      </div>
    </Card>
  );
}

/** Unpaid invoices: counts plus the most urgent ones. Works on the dark panel (inverted) or a card. */
export function UnpaidList({ unpaid, inverted }: { unpaid: UnpaidSummary; inverted?: boolean }) {
  const today = todayJakarta();
  if (unpaid.count === 0) return <EmptyState inverted={inverted} title="Semua tagihan lunas" />;
  return (
    <div className="flex flex-col gap-3">
      <p className={cx("text-sm", inverted ? "text-white/70" : "text-muted")}>
        {unpaid.count} belum lunas · {unpaid.overdue} telat · sisa {formatRupiah(unpaid.remaining)}
      </p>
      <ul className="flex flex-col gap-2" aria-label="Tagihan belum lunas">
        {unpaid.top.map((inv) => {
          const late = inv.overdue ? Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${inv.dueDate}T00:00:00Z`)) / 86_400_000) : 0;
          const st = inv.overdue ? { tone: "warn" as const, label: "Telat" } : INVOICE_STATUS[inv.status as InvoiceStatus];
          return (
            <li key={inv.id} className={cx("flex items-center justify-between gap-3 rounded-[18px] p-3", inverted ? "bg-white/5" : "bg-bg")}>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">
                  Kamar {inv.roomNumber} · {inv.tenantName}
                </p>
                <p className={cx("text-xs", inverted ? "text-white/60" : "text-muted")}>
                  {late > 0 ? `Telat ${late} hari` : `Jatuh tempo ${dateLabel(inv.dueDate)}`}
                </p>
                <StatusDot tone={st.tone} label={st.label} className={cx("mt-1 text-xs", inverted ? "text-white/80" : "")} />
              </div>
              <span className="shrink-0 text-sm font-semibold tabular-nums">{formatRupiah(inv.remaining)}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function LowStockList({ items }: { items: LowStock[] }) {
  if (items.length === 0) return <EmptyState inverted title="Stok aman" />;
  return (
    <ul className="flex flex-col gap-2" aria-label="Stok menipis">
      {items.map((s) => (
        <li key={s.id} className="flex items-center gap-3 rounded-[18px] bg-white/5 p-3">
          <span className="inline-flex size-9 items-center justify-center rounded-full bg-white/10" aria-hidden>
            <Package className="size-4" />
          </span>
          <span className="min-w-0 flex-1 truncate text-sm">{s.name}</span>
          <span className="text-sm font-semibold tabular-nums text-warn">
            {s.quantity.toLocaleString("id-ID")} {s.unit}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function ContractsCard({ contracts }: { contracts: ContractReminder[] }) {
  const today = todayJakarta();
  return (
    <Card>
      <SectionTitle subtitle={`Berakhir dalam ${CONTRACT_REMINDER_DAYS} hari atau sudah lewat`}>Kontrak berakhir</SectionTitle>
      {contracts.length === 0 ? (
        <EmptyState icon={<CalendarX2 className="size-5" aria-hidden />} title="Tidak ada kontrak berakhir" />
      ) : (
        <ul className="flex flex-col gap-2" aria-label="Kontrak berakhir">
          {contracts.map((c) => (
            <li key={c.tenantId}>
              <Link href={`/kost/penghuni/${c.tenantId}`} className="flex items-center gap-3 rounded-[18px] bg-bg px-4 py-3 hover:bg-line">
                <CalendarClock className="size-4 shrink-0" aria-hidden />
                <span className="min-w-0 flex-1 truncate text-sm font-semibold">
                  Kamar {c.roomNumber} · {c.name}
                </span>
                <span className={cx("shrink-0 text-xs", c.endDate < today ? "font-semibold text-danger" : "text-muted")}>
                  {c.endDate < today ? `Lewat ${dateLabel(c.endDate)}` : dateLabel(c.endDate)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export function BookingsTodayCard({ bookings }: { bookings: TodayBooking[] }) {
  return (
    <Card>
      <SectionTitle subtitle={`${bookings.length} booking`} action={<MoreLink href="/barber/booking">Semua booking</MoreLink>}>
        Booking hari ini
      </SectionTitle>
      {bookings.length === 0 ? (
        <EmptyState icon={<Scissors className="size-5" aria-hidden />} title="Belum ada booking hari ini" />
      ) : (
        <ul className="grid gap-2 sm:grid-cols-2" aria-label="Booking hari ini">
          {bookings.map((b, i) => (
            <li key={b.id} className={cx("flex flex-col gap-1 rounded-[18px] px-4 py-3", i === 0 && b.status === "menunggu" ? "bg-accent text-accent-ink" : "bg-bg")}>
              <div className="flex items-center justify-between gap-2">
                <span className="truncate font-semibold">{b.customer}</span>
                <span className="shrink-0 text-sm font-semibold tabular-nums">{b.time}</span>
              </div>
              <span className="truncate text-xs opacity-70">
                {b.service} · {b.barber}
              </span>
              <StatusDot tone={BOOKING_STATUS[b.status].tone} label={BOOKING_STATUS[b.status].label} className="text-xs" />
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
