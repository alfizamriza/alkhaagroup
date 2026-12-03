"use client";

import { Pencil } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { BackLink } from "@/components/master/back-link";
import { Card, SectionTitle } from "@/components/ui/card";
import { Tag } from "@/components/ui/chip";
import { Dialog } from "@/components/ui/dialog";
import { FormMessage } from "@/components/ui/field";
import { PageHeader } from "@/components/ui/page-header";
import { PhotoUploader, type Photo } from "@/components/ui/photo-uploader";
import { PillButton } from "@/components/ui/pill-button";
import { StatusDot } from "@/components/ui/status-dot";
import { COMMISSION_LABEL, describeCommission, type CommissionType } from "@/lib/barber";
import { cx } from "@/lib/cx";
import { formatRupiah } from "@/lib/format";
import { useFormAction } from "@/lib/use-form-action";
import { saveCategoryCommission } from "../actions";
import { BarberForm } from "../barber-form";
import { CommissionFields } from "../commission-fields";
import type { BarberRow } from "../data";

export type CategoryCommissionRow = {
  categoryId: string;
  categoryName: string;
  override: { type: CommissionType; value: number } | null;
  effective: { type: CommissionType; value: number };
  example: { serviceName: string; price: number; commission: number } | null;
};

export function BarberDetail({ barber, rows, photos }: { barber: BarberRow; rows: CategoryCommissionRow[]; photos: Photo[] }) {
  const [editing, setEditing] = useState(false);
  const [editCat, setEditCat] = useState<CategoryCommissionRow | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const done = (m?: string) => {
    setEditing(false);
    setEditCat(null);
    if (m) setNotice(m);
  };

  return (
    <div className="flex flex-col gap-6">
      <BackLink href="/pengaturan/tukang-cukur" label="Semua tukang cukur" />
      <PageHeader
        title={barber.name}
        action={
          <PillButton icon={<Pencil className="size-4" aria-hidden />} onClick={() => setEditing(true)}>
            Ubah Data
          </PillButton>
        }
      />
      {notice && <FormMessage tone="success">{notice}</FormMessage>}

      <div className="grid gap-6 lg:grid-cols-[340px_minmax(0,1fr)]">
        <div className="flex flex-col gap-6">
          <Card className="flex flex-col gap-4">
            <SectionTitle>Data</SectionTitle>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
              <dt className="text-muted">Kontak</dt>
              <dd className="font-medium">{barber.phone ?? "-"}</dd>
              <dt className="text-muted">Status</dt>
              <dd>
                <StatusDot tone={barber.isActive ? "ok" : "neutral"} label={barber.isActive ? "Aktif" : "Nonaktif"} />
              </dd>
              <dt className="text-muted">Bagi hasil default</dt>
              <dd className="font-medium">
                {COMMISSION_LABEL[barber.commissionType]}
                <span className="block text-xs font-normal text-muted">
                  {describeCommission(barber.commissionType, barber.commissionValue)}
                </span>
              </dd>
            </dl>
          </Card>
          <Card>
            <SectionTitle subtitle="Tampil di kasir dan booking">Foto</SectionTitle>
            <PhotoUploader business="barber" refTable="barbers" refId={barber.id} photos={photos} label={barber.name} maxPhotos={1} />
          </Card>
        </div>

        <Card>
          <SectionTitle subtitle="Pengaturan khusus menimpa default untuk kategori itu. Berlaku untuk transaksi baru.">
            Bagi hasil per kategori
          </SectionTitle>
          <ul className="flex flex-col gap-3">
            {rows.map((r) => (
              <li key={r.categoryId} className={cx("flex flex-wrap items-center gap-3 rounded-[18px] p-4", r.override ? "bg-accent" : "bg-bg")}>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{r.categoryName}</p>
                  <p className={cx("text-sm", r.override ? "text-accent-ink/70" : "text-muted")}>
                    {describeCommission(r.effective.type, r.effective.value)}
                  </p>
                  {r.example && (
                    <p className={cx("mt-1 text-xs", r.override ? "text-accent-ink/70" : "text-muted")}>
                      Contoh: {r.example.serviceName} {formatRupiah(r.example.price)} → komisi {formatRupiah(r.example.commission)}
                    </p>
                  )}
                </div>
                <Tag className={r.override ? "border-black/20" : undefined}>{r.override ? "Khusus" : "Ikut default"}</Tag>
                <PillButton variant={r.override ? "primary" : "secondary"} onClick={() => setEditCat(r)}>
                  Atur
                </PillButton>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <Dialog open={editing} onClose={() => setEditing(false)} title={`Ubah ${barber.name}`}>
        {editing && <BarberForm barber={barber} onDone={done} />}
      </Dialog>
      <Dialog
        open={!!editCat}
        onClose={() => setEditCat(null)}
        title={editCat ? `Bagi hasil: ${editCat.categoryName}` : ""}
        description={barber.name}
      >
        {editCat && <CategoryCommissionForm barber={barber} row={editCat} onDone={done} />}
      </Dialog>
    </div>
  );
}

function CategoryCommissionForm({
  barber,
  row,
  onDone,
}: {
  barber: BarberRow;
  row: CategoryCommissionRow;
  onDone: (m?: string) => void;
}) {
  const [state, onSubmit, pending] = useFormAction(saveCategoryCommission);
  const [mode, setMode] = useState<"default" | "custom">(row.override ? "custom" : "default");
  const called = useRef(false);
  useEffect(() => {
    if (state.ok && !called.current) {
      called.current = true;
      onDone(state.message);
    }
  }, [state, onDone]);

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <input type="hidden" name="barber_id" value={barber.id} />
      <input type="hidden" name="category_id" value={row.categoryId} />
      {state.message && !state.ok && <FormMessage tone="error">{state.message}</FormMessage>}
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1.5 text-sm font-medium">Pengaturan</legend>
        {(
          [
            ["default", `Ikut default (${describeCommission(barber.commissionType, barber.commissionValue)})`],
            ["custom", "Khusus untuk kategori ini"],
          ] as const
        ).map(([value, label]) => (
          <label key={value} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-input bg-bg px-4 text-sm">
            <input type="radio" name="mode" value={value} checked={mode === value} onChange={() => setMode(value)} className="size-4 accent-[var(--ink)]" />
            {label}
          </label>
        ))}
      </fieldset>
      {mode === "custom" && (
        <CommissionFields
          idPrefix="c"
          defaultType={row.override?.type ?? barber.commissionType}
          defaultValue={row.override?.value}
          errors={state.fieldErrors ?? {}}
        />
      )}
      <PillButton type="submit" disabled={pending} className="mt-2 w-full">
        {pending ? "Menyimpan…" : "Simpan"}
      </PillButton>
    </form>
  );
}
