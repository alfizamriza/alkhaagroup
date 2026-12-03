"use client";

import { DoorOpen, MessageCircle, Pencil } from "lucide-react";
import { useActionState, useEffect, useRef, useState } from "react";
import { Card, SectionTitle } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Field, FormMessage, Input } from "@/components/ui/field";
import { PillButton } from "@/components/ui/pill-button";
import { StatusDot } from "@/components/ui/status-dot";
import type { ActionState } from "@/lib/action-state";
import { waLink } from "@/lib/booking";
import { formatDate, formatRupiah } from "@/lib/format";
import { endTenant } from "./actions";
import type { TenantRow } from "./data";
import { TenantForm } from "./tenant-form";

const d = (iso: string) => formatDate(`${iso}T12:00:00+07:00`);

/** Tenant facts + Ubah / Akhiri (active tenants only). No delete anywhere. */
export function TenantPanel({
  tenant,
  today,
  roomLabel,
  initialNotice,
}: {
  tenant: TenantRow;
  today: string;
  roomLabel?: string;
  initialNotice?: string;
}) {
  const [mode, setMode] = useState<"edit" | "end" | null>(null);
  const [notice, setNotice] = useState<string | null>(initialNotice ?? null);
  const active = tenant.status === "aktif";
  const done = (m?: string) => {
    setMode(null);
    if (m) setNotice(m);
  };

  return (
    <Card className="flex flex-col gap-4">
      <SectionTitle
        subtitle={roomLabel}
        action={<StatusDot tone={active ? "ok" : "neutral"} label={active ? "Aktif" : "Selesai"} />}
      >
        {tenant.fullName}
      </SectionTitle>
      {notice && <FormMessage tone="success">{notice}</FormMessage>}
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
        <dt className="text-muted">Kontak</dt>
        <dd className="font-medium">
          {tenant.phone ? (
            <a href={waLink(tenant.phone)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1.5 underline-offset-2 hover:underline">
              <MessageCircle className="size-4" aria-hidden /> {tenant.phone}
            </a>
          ) : (
            "-"
          )}
        </dd>
        <dt className="text-muted">Mulai</dt>
        <dd className="font-medium">{d(tenant.startDate)}</dd>
        <dt className="text-muted">{active ? "Rencana selesai" : "Selesai"}</dt>
        <dd className="font-medium">{tenant.endDate ? d(tenant.endDate) : "-"}</dd>
        <dt className="text-muted">Deposit</dt>
        <dd className="font-medium tabular-nums">{formatRupiah(tenant.deposit)}</dd>
        {tenant.notes && (
          <>
            <dt className="text-muted">Catatan</dt>
            <dd>{tenant.notes}</dd>
          </>
        )}
      </dl>
      {active && (
        <div className="flex flex-wrap gap-2">
          <PillButton variant="secondary" className="bg-bg" icon={<Pencil className="size-4" aria-hidden />} onClick={() => { setNotice(null); setMode("edit"); }}>
            Ubah
          </PillButton>
          <PillButton icon={<DoorOpen className="size-4" aria-hidden />} onClick={() => { setNotice(null); setMode("end"); }}>
            Akhiri penghuni
          </PillButton>
        </div>
      )}
      <Dialog open={mode === "edit"} onClose={() => setMode(null)} title={`Ubah ${tenant.fullName}`}>
        {mode === "edit" && <TenantForm tenant={tenant} today={today} onDone={done} />}
      </Dialog>
      <Dialog open={mode === "end"} onClose={() => setMode(null)} title="Akhiri penghuni?" description={tenant.fullName}>
        {mode === "end" && <EndTenantForm tenant={tenant} today={today} onDone={done} onCancel={() => setMode(null)} />}
      </Dialog>
    </Card>
  );
}

function EndTenantForm({
  tenant,
  today,
  onDone,
  onCancel,
}: {
  tenant: TenantRow;
  today: string;
  onDone: (m?: string) => void;
  onCancel: () => void;
}) {
  const [state, action, pending] = useActionState<ActionState, FormData>(endTenant, {});
  const called = useRef(false);
  useEffect(() => {
    if (state.ok && !called.current) {
      called.current = true;
      onDone(state.message);
    }
  }, [state, onDone]);
  const err = state.fieldErrors ?? {};
  return (
    <form action={action} noValidate className="flex flex-col gap-4">
      <input type="hidden" name="id" value={tenant.id} />
      {state.message && !state.ok && <FormMessage tone="error">{state.message}</FormMessage>}
      <p className="text-sm text-muted">Status penghuni menjadi selesai dan kamar otomatis kosong. Data dan dokumennya tetap tersimpan di riwayat.</p>
      <Field label="Tanggal selesai" htmlFor="e-end_date" error={err.end_date}>
        <Input id="e-end_date" name="end_date" type="date" defaultValue={today} min={tenant.startDate} max={today} aria-invalid={err.end_date ? true : undefined} />
      </Field>
      <div className="flex gap-2">
        <PillButton variant="secondary" className="flex-1 bg-bg" onClick={onCancel}>
          Batal
        </PillButton>
        <PillButton type="submit" disabled={pending} className="flex-1">
          {pending ? "Memproses…" : "Akhiri"}
        </PillButton>
      </div>
    </form>
  );
}
