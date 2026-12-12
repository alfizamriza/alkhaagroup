"use client";

import { ArrowRight, MessageCircle, UsersRound } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Card, SectionTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { daysAgoLabel, reminderWaitDays } from "@/lib/customer";
import { cx } from "@/lib/cx";
import { useWaReminder } from "../barber/pelanggan/use-wa-reminder";
import type { WinbackCard as WinbackData, WinbackTabKey } from "./data";

const TABS: { key: WinbackTabKey; label: string }[] = [
  { key: "3_minggu", label: "3 minggu" },
  { key: "1_bulan", label: "1 bulan+" },
];

const daysSince = (iso: string) => Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000));

/**
 * "Pelanggan belum balik": customers who agreed to be contacted and have not come back, oldest first
 * (max 5 per tab). "Ingatkan" opens WhatsApp with the winback template and records the reminder; the
 * database refuses it within 14 days of the previous one. Rows reminded in this session stay marked.
 */
export function WinbackCard({ data }: { data: WinbackData }) {
  const router = useRouter();
  const [tab, setTab] = useState<WinbackTabKey>(data.tabs["3_minggu"].rows.length || !data.tabs["1_bulan"].rows.length ? "3_minggu" : "1_bulan");
  const [sent, setSent] = useState<Set<string>>(new Set());
  const [busyId, setBusyId] = useState<string | null>(null);
  const { open, pending, error, fallbackUrl } = useWaReminder();
  const current = data.tabs[tab];
  const range = tab === "3_minggu" ? `${data.minDays}–${data.monthDays - 1} hari` : `${data.monthDays} hari atau lebih`;
  const allHref = `/barber/pelanggan?segmen=belum_balik&hari=${tab === "3_minggu" ? data.minDays : data.monthDays}`;

  function remind(id: string) {
    if (!data.templateId) return;
    setBusyId(id);
    open(id, data.templateId, () => {
      setSent((s) => new Set(s).add(id));
      router.refresh();
    });
  }

  return (
    <Card className="flex flex-col gap-4" role="region" aria-labelledby="pelanggan-belum-balik">
      <SectionTitle
        subtitle={`Tidak datang ${range}`}
        action={
          <Link href={allHref} className="inline-flex min-h-11 items-center gap-1.5 rounded-chip bg-bg px-4 text-sm font-semibold transition hover:bg-line">
            Lihat semua <ArrowRight className="size-4" aria-hidden />
          </Link>
        }
      >
        <span id="pelanggan-belum-balik">Pelanggan belum balik</span>
      </SectionTitle>

      <div role="tablist" aria-label="Lama tidak datang" className="inline-flex self-start rounded-chip bg-bg p-1">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            id={`winback-tab-${t.key}`}
            aria-selected={tab === t.key}
            aria-controls="winback-panel"
            onClick={() => setTab(t.key)}
            className={cx(
              "inline-flex min-h-11 items-center gap-2 rounded-chip px-4 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink",
              tab === t.key ? "bg-surface-dark text-white" : "text-ink hover:bg-white/70",
            )}
          >
            {t.label}
            <span className={cx("tabular-nums", tab === t.key ? "text-white/70" : "text-muted")}>{data.tabs[t.key].total}</span>
          </button>
        ))}
      </div>

      <div role="tabpanel" id="winback-panel" aria-labelledby={`winback-tab-${tab}`}>
        {current.rows.length === 0 ? (
          <EmptyState icon={<UsersRound className="size-5" aria-hidden />} title="Semua pelanggan masih aktif" />
        ) : (
          <ul className="flex flex-col gap-2">
            {current.rows.map((r) => {
              const justSent = sent.has(r.id);
              const wait = reminderWaitDays(r.lastReminderAt);
              const blocked = justSent || wait > 0 || !data.templateId;
              const note = justSent
                ? "Sudah diingatkan"
                : wait > 0 && r.lastReminderAt
                  ? `Diingatkan ${daysAgoLabel(daysSince(r.lastReminderAt))}`
                  : null;
              return (
                <li key={r.id} className="flex items-center gap-3 rounded-[18px] bg-bg px-4 py-2.5 text-sm">
                  <Link href={`/barber/pelanggan/${r.id}`} className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{r.name}</span>
                    <span className="block truncate text-xs text-muted">
                      {daysAgoLabel(r.days)}
                      {r.lastService ? ` · ${r.lastService}` : ""}
                    </span>
                    {note && <span className="block text-xs font-medium text-ok">{note}</span>}
                  </Link>
                  <button
                    type="button"
                    onClick={() => remind(r.id)}
                    disabled={blocked || pending}
                    aria-label={`Ingatkan ${r.name} via WhatsApp`}
                    className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-chip bg-surface-dark px-3.5 text-xs font-semibold text-white transition hover:bg-black disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <MessageCircle className="size-4" aria-hidden />
                    {pending && busyId === r.id ? "…" : "Ingatkan"}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {!data.templateId && current.rows.length > 0 && (
        <p className="text-xs text-muted">Belum ada template &quot;Ajak balik&quot; yang aktif. Super Admin bisa menambahkannya di Pengaturan → Template Pesan.</p>
      )}
      {error && (
        <p role="alert" className="rounded-input bg-danger/10 px-3 py-2 text-sm text-danger">
          {error}
        </p>
      )}
      {fallbackUrl && (
        <a href={fallbackUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center justify-center rounded-chip bg-bg px-4 text-sm font-semibold">
          Pengingat tercatat. Ketuk untuk membuka WhatsApp
        </a>
      )}
    </Card>
  );
}
