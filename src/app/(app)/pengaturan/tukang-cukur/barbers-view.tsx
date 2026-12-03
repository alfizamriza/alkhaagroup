"use client";

import { Pencil, Plus, Power, Settings2, UserRound } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { BackLink } from "@/components/master/back-link";
import { DataCard } from "@/components/ui/data-card";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { FormMessage } from "@/components/ui/field";
import { FilterBar } from "@/components/ui/filter-bar";
import { PageHeader } from "@/components/ui/page-header";
import { PillButton } from "@/components/ui/pill-button";
import { StatNumber } from "@/components/ui/stat-number";
import { COMMISSION_LABEL, describeCommission } from "@/lib/barber";
import { galleryUrl } from "@/lib/storage";
import { BarberForm } from "./barber-form";
import type { BarberRow } from "./data";
import { ToggleBarberForm } from "./toggle-barber-form";

type Mode = { type: "form"; barber?: BarberRow } | { type: "toggle"; barber: BarberRow } | null;
const smallBtn = "inline-flex min-h-11 items-center gap-1.5 rounded-chip bg-bg px-3 text-xs font-semibold hover:bg-line";

export function BarbersView({ barbers, overrides }: { barbers: BarberRow[]; overrides: Record<string, number> }) {
  const [mode, setMode] = useState<Mode>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [filter, setFilter] = useState("semua");
  const done = (m?: string) => {
    setMode(null);
    if (m) setNotice(m);
  };
  const active = barbers.filter((b) => b.isActive).length;
  const visible = barbers.filter((b) => (filter === "nonaktif" ? !b.isActive : filter === "aktif" ? b.isActive : true));

  return (
    <div className="flex flex-col gap-6">
      <BackLink href="/pengaturan" label="Pengaturan" />
      <PageHeader
        title="Tukang Cukur"
        action={
          <PillButton icon={<Plus className="size-4" aria-hidden />} onClick={() => { setNotice(null); setMode({ type: "form" }); }}>
            Tambah Tukang Cukur
          </PillButton>
        }
        stats={
          <>
            <StatNumber value={String(active)} label="Aktif" tone="ok" />
            <StatNumber value={String(barbers.length - active)} label="Nonaktif" tone="neutral" />
          </>
        }
      />
      {notice && <FormMessage tone="success">{notice}</FormMessage>}
      <FilterBar
        label="Filter tukang cukur"
        onChange={setFilter}
        options={[
          { value: "semua", label: "Semua" },
          { value: "aktif", label: "Aktif", tone: "ok" },
          { value: "nonaktif", label: "Nonaktif", tone: "neutral" },
        ]}
      />
      {visible.length === 0 ? (
        <div className="rounded-card bg-surface p-5">
          <EmptyState
            icon={<UserRound className="size-6" aria-hidden />}
            title={barbers.length === 0 ? "Belum ada tukang cukur" : "Tidak ada data pada filter ini"}
            description={barbers.length === 0 ? 'Klik "Tambah Tukang Cukur" untuk menambah.' : undefined}
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {visible.map((b) => {
            const n = overrides[b.id] ?? 0;
            return (
              <DataCard
                key={b.id}
                title={b.name}
                subtitle={b.phone ?? "Tanpa kontak"}
                imageUrl={b.photoPath ? galleryUrl(b.photoPath) : undefined}
                tags={[COMMISSION_LABEL[b.commissionType], ...(n ? [`${n} kategori khusus`] : [])]}
                meta={describeCommission(b.commissionType, b.commissionValue)}
                status={b.isActive ? { tone: "ok", label: "Aktif" } : { tone: "neutral", label: "Nonaktif" }}
                menu={null}
                footer={
                  <>
                    <button type="button" className={smallBtn} onClick={() => setMode({ type: "form", barber: b })}>
                      <Pencil className="size-4" aria-hidden /> Ubah
                    </button>
                    <Link href={`/pengaturan/tukang-cukur/${b.id}`} className={smallBtn}>
                      <Settings2 className="size-4" aria-hidden /> Detail
                    </Link>
                    <button type="button" className={smallBtn} onClick={() => setMode({ type: "toggle", barber: b })}>
                      <Power className="size-4" aria-hidden /> {b.isActive ? "Nonaktifkan" : "Aktifkan"}
                    </button>
                  </>
                }
              />
            );
          })}
        </div>
      )}
      <Dialog
        open={mode?.type === "form"}
        onClose={() => setMode(null)}
        title={mode?.type === "form" && mode.barber ? `Ubah ${mode.barber.name}` : "Tambah tukang cukur"}
      >
        {mode?.type === "form" && <BarberForm barber={mode.barber} onDone={done} />}
      </Dialog>
      <Dialog
        open={mode?.type === "toggle"}
        onClose={() => setMode(null)}
        title={mode?.type === "toggle" && mode.barber.isActive ? "Nonaktifkan tukang cukur?" : "Aktifkan tukang cukur?"}
        description={mode?.type === "toggle" ? mode.barber.name : undefined}
      >
        {mode?.type === "toggle" && <ToggleBarberForm barber={mode.barber} onDone={done} onCancel={() => setMode(null)} />}
      </Dialog>
    </div>
  );
}
