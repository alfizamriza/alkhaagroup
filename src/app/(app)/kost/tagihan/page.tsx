import { CalendarClock, MessageCircle } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Card, SectionTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { StatNumber } from "@/components/ui/stat-number";
import { requireRole } from "@/lib/auth/session";
import { waMessageLink } from "@/lib/booking";
import { cx } from "@/lib/cx";
import { formatDate, formatRupiah, formatRupiahShort, todayJakarta } from "@/lib/format";
import { CONTRACT_REMINDER_DAYS, INVOICE_FILTERS, PAYMENT_DAYS_BACK, type InvoiceFilter } from "@/lib/kost";
import { kostProofFolder } from "@/lib/storage";
import { GenerateInvoices } from "../generate-invoices";
import { loadContractReminders, loadInvoices, loadPayMethods } from "../invoice-data";
import { InvoiceList } from "../invoice-list";
import { KostTabs } from "../kost-tabs";

export const metadata: Metadata = { title: "Tagihan Kost · Alkhaa Group" };

const d = (iso: string) => formatDate(`${iso}T12:00:00+07:00`);

function shiftDays(date: string, days: number) {
  const x = new Date(`${date}T12:00:00+07:00`);
  x.setUTCDate(x.getUTCDate() + days);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(x);
}

export default async function InvoicesPage({ searchParams }: PageProps<"/kost/tagihan">) {
  const profile = await requireRole("super_admin", "admin_kost");
  const sp = await searchParams;
  const filter: InvoiceFilter = INVOICE_FILTERS.some((f) => f.value === sp.status) ? (sp.status as InvoiceFilter) : "belum";
  const today = todayJakarta();
  const [invoices, open, methods, contracts] = await Promise.all([
    loadInvoices({ filter }),
    filter === "belum" ? null : loadInvoices({ filter: "belum" }),
    loadPayMethods(),
    loadContractReminders(),
  ]);
  const unpaid = open ?? invoices;
  const overdue = unpaid.filter((i) => i.overdue).length;
  const outstanding = unpaid.reduce((s, i) => s + i.remaining, 0);

  return (
    <div className="flex flex-col gap-6">
      <KostTabs current="/kost/tagihan" />
      <PageHeader
        title="Tagihan"
        action={<GenerateInvoices />}
        stats={
          <>
            <StatNumber value={String(unpaid.length)} label="Belum lunas" tone="neutral" />
            <StatNumber value={String(overdue)} label="Telat" tone="warn" />
            <StatNumber value={formatRupiahShort(outstanding)} label="Total sisa" />
          </>
        }
      />

      {contracts.length > 0 && (
        <Card>
          <SectionTitle subtitle={`Berakhir dalam ${CONTRACT_REMINDER_DAYS} hari atau sudah lewat`}>Kontrak akan berakhir</SectionTitle>
          <ul className="flex flex-col gap-2">
            {contracts.map((c) => (
              <li key={c.tenantId} className="flex flex-wrap items-center justify-between gap-3 rounded-[18px] bg-bg px-4 py-3">
                <Link href={`/kost/penghuni/${c.tenantId}`} className="min-w-0 underline-offset-2 hover:underline">
                  <span className="block truncate font-semibold">
                    Kamar {c.roomNumber} · {c.name}
                  </span>
                  <span className={cx("flex items-center gap-1 text-xs", c.endDate < today ? "font-semibold text-danger" : "text-muted")}>
                    <CalendarClock className="size-3.5" aria-hidden />
                    {c.endDate < today ? `Lewat sejak ${d(c.endDate)}` : `Berakhir ${d(c.endDate)}`}
                  </span>
                </Link>
                {c.phone && (
                  <a
                    href={waMessageLink(
                      c.phone,
                      `Halo ${c.name}, kontrak kost kamar ${c.roomNumber} berakhir ${d(c.endDate)}. Mohon konfirmasi apakah akan diperpanjang. Terima kasih.`,
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-chip bg-surface px-4 text-sm font-semibold hover:bg-line"
                  >
                    <MessageCircle className="size-4" aria-hidden /> WhatsApp
                  </a>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}

      <nav aria-label="Filter tagihan" className="flex gap-2 overflow-x-auto">
        {INVOICE_FILTERS.map((f) => (
          <Link
            key={f.value}
            href={`/kost/tagihan?status=${f.value}`}
            aria-current={f.value === filter ? "page" : undefined}
            className={cx(
              "inline-flex min-h-11 shrink-0 items-center rounded-chip px-4 text-sm font-medium transition",
              f.value === filter ? "bg-surface-dark text-white" : "bg-surface hover:bg-white/70",
            )}
          >
            {f.label}
          </Link>
        ))}
      </nav>

      <InvoiceList
        canCorrect={profile.role === "super_admin"}
        invoices={invoices}
        methods={methods}
        proofFolder={kostProofFolder(profile.id)}
        today={today}
        minDate={profile.role === "super_admin" ? undefined : shiftDays(today, -PAYMENT_DAYS_BACK)}
        emptyTitle={filter === "lunas" ? "Belum ada tagihan lunas" : filter === "telat" ? "Tidak ada tagihan telat" : "Tidak ada tagihan"}
      />
      {invoices.length > 0 && (
        <p className="text-xs text-muted">Total ditampilkan: {formatRupiah(invoices.reduce((s, i) => s + i.amount, 0))}</p>
      )}
    </div>
  );
}
