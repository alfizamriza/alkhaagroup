import { ChevronLeft, History, MessageCircle } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { StatNumber } from "@/components/ui/stat-number";
import { requireRole } from "@/lib/auth/session";
import { contactStatus, daysAgoLabel, reminderWaitDays } from "@/lib/customer";
import { formatDate, formatDateTime, formatRupiah } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { BarberTabs } from "../../barber-tabs";
import { loadCustomerStats, templateVars } from "../data";
import { CustomerActions } from "./customer-actions";
import { ReminderPanel } from "./reminder-panel";

export const metadata: Metadata = { title: "Detail pelanggan · Alkhaa Group" };

export default async function CustomerPage({ params }: PageProps<"/barber/pelanggan/[id]">) {
  const profile = await requireRole("super_admin", "kasir_barber");
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  const supabase = await createClient();
  const { data: c, error } = await supabase
    .from("customers")
    .select("id, name, phone, birth_date, notes, marketing_consent, consent_at, opt_out_at, created_at")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error("Gagal memuat pelanggan.");
  if (!c) notFound();

  const [stats, visitsRes, remindersRes, templatesRes] = await Promise.all([
    loadCustomerStats(c.id, c.phone),
    supabase.rpc("customer_visits", { p_customer_id: c.id, p_limit: 50 }),
    supabase
      .from("customer_reminders")
      .select("id, sent_at, message_text, message_templates(name)")
      .eq("customer_id", c.id)
      .order("sent_at", { ascending: false })
      .limit(20),
    supabase.from("message_templates").select("id, name, kind, body").eq("is_active", true).order("name"),
  ]);
  if (visitsRes.error || remindersRes.error || templatesRes.error) throw new Error("Gagal memuat riwayat pelanggan.");
  const visits = visitsRes.data ?? [];
  const reminders = remindersRes.data ?? [];
  const status = contactStatus(c);

  return (
    <div className="flex flex-col gap-6">
      <BarberTabs role={profile.role} current="/barber/pelanggan" />
      <PageHeader
        title={c.name}
        eyebrow={
          <Link href="/barber/pelanggan" className="inline-flex min-h-11 items-center gap-1 self-start text-sm text-muted hover:text-ink">
            <ChevronLeft className="size-4" aria-hidden /> Semua pelanggan
          </Link>
        }
        stats={
          <>
            <StatNumber value={`${stats.visitCount}×`} label="Kunjungan" />
            <StatNumber value={daysAgoLabel(stats.daysSinceLastVisit)} label="Terakhir datang" tone={stats.daysSinceLastVisit !== null && stats.daysSinceLastVisit >= 30 ? "warn" : undefined} />
            <StatNumber value={formatRupiah(stats.totalSpent)} label="Total belanja" />
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="flex min-w-0 flex-col gap-6">
          <CustomerActions
            isSuperAdmin={profile.role === "super_admin"}
            customer={{
              id: c.id,
              name: c.name,
              phone: c.phone,
              birthDate: c.birth_date,
              notes: c.notes,
              marketingConsent: c.marketing_consent,
              optOutAt: c.opt_out_at,
              consentAt: c.consent_at,
            }}
            favoriteService={stats.favoriteService}
            lastBarber={stats.lastBarber}
          />

          <section aria-labelledby="riwayat-kunjungan" className="flex flex-col gap-3 rounded-card bg-surface p-5">
            <h2 id="riwayat-kunjungan" className="flex items-center gap-2 text-base font-semibold">
              <History className="size-4" aria-hidden /> Riwayat kunjungan
            </h2>
            {visits.length === 0 ? (
              <EmptyState title="Belum ada kunjungan tercatat" description="Pilih pelanggan ini di kasir agar kunjungannya tercatat." />
            ) : (
              <ul className="flex flex-col divide-y divide-bg">
                {visits.map((v) => (
                  <li key={v.transaction_id} className="flex items-start justify-between gap-3 py-3 text-sm">
                    <div className="min-w-0">
                      <p className="font-medium">{v.services ?? "-"}</p>
                      <p className="text-xs text-muted">
                        {formatDateTime(v.trx_at)} · {v.barber}
                        {v.payment_method ? ` · ${v.payment_method}` : ""}
                      </p>
                    </div>
                    <span className="shrink-0 font-semibold tabular-nums">{formatRupiah(v.total)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <div className="flex min-w-0 flex-col gap-6">
          <ReminderPanel
            customerId={c.id}
            canContact={status.canContact}
            statusLabel={status.label}
            waitDays={reminderWaitDays(stats.lastReminderAt)}
            templates={(templatesRes.data ?? []).map((t) => ({ id: t.id, name: t.name, kind: t.kind, body: t.body }))}
            vars={templateVars(c.name, stats)}
          />

          <section aria-labelledby="riwayat-pengingat" className="flex flex-col gap-3 rounded-card bg-surface p-5">
            <h2 id="riwayat-pengingat" className="flex items-center gap-2 text-base font-semibold">
              <MessageCircle className="size-4" aria-hidden /> Riwayat pengingat
            </h2>
            {reminders.length === 0 ? (
              <EmptyState title="Belum pernah diingatkan" />
            ) : (
              <ul className="flex flex-col gap-3">
                {reminders.map((r) => (
                  <li key={r.id} className="rounded-[18px] bg-bg p-3 text-sm">
                    <p className="text-xs text-muted">
                      {formatDateTime(r.sent_at)}
                      {(r.message_templates as { name: string } | null)?.name ? ` · ${(r.message_templates as { name: string }).name}` : ""}
                    </p>
                    <p className="mt-1 whitespace-pre-line">{r.message_text}</p>
                  </li>
                ))}
              </ul>
            )}
            <p className="text-xs text-muted">Dicatat saat WhatsApp dibuka dari aplikasi. Terdaftar sejak {formatDate(c.created_at)}.</p>
          </section>
        </div>
      </div>
    </div>
  );
}
