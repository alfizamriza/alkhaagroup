"use client";

import { BedDouble, Camera, Pencil, Plus, Power } from "lucide-react";
import Link from "next/link";
import { useActionState, useEffect, useRef, useState } from "react";
import { BackLink } from "@/components/master/back-link";
import { SectionTitle } from "@/components/ui/card";
import { DataCard } from "@/components/ui/data-card";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { FormMessage } from "@/components/ui/field";
import { FilterBar } from "@/components/ui/filter-bar";
import { PageHeader } from "@/components/ui/page-header";
import { PillButton } from "@/components/ui/pill-button";
import { StatNumber } from "@/components/ui/stat-number";
import type { ActionState } from "@/lib/action-state";
import { formatRupiah } from "@/lib/format";
import { ROOM_STATUS } from "@/lib/kost";
import { galleryUrl } from "@/lib/storage";
import { toggleRoom } from "./actions";
import type { FacilityOption, RoomRow, RoomTypeOption } from "./data";
import { RoomForm } from "./room-form";

type Mode = { type: "form"; room?: RoomRow } | { type: "toggle"; room: RoomRow } | null;

const smallBtn =
  "inline-flex min-h-11 items-center gap-1.5 rounded-chip bg-bg px-3 text-xs font-semibold hover:bg-line";

export function periodShort(p: RoomRow["pricePeriod"]) {
  return p === "bulanan" ? "/bln" : "/thn";
}

export function RoomsView({
  rooms,
  types,
  facilities,
}: {
  rooms: RoomRow[];
  types: RoomTypeOption[];
  facilities: FacilityOption[];
}) {
  const [mode, setMode] = useState<Mode>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [filter, setFilter] = useState("semua");
  const done = (m?: string) => {
    setMode(null);
    if (m) setNotice(m);
  };

  const active = rooms.filter((r) => r.isActive);
  const count = (s: RoomRow["status"]) => active.filter((r) => r.status === s).length;
  const visible = rooms.filter((r) =>
    filter === "nonaktif" ? !r.isActive : r.isActive && (filter === "semua" || r.status === filter),
  );
  const floors = [...new Set(visible.map((r) => r.floor))].sort((a, b) => a - b);

  return (
    <div className="flex flex-col gap-6">
      <BackLink href="/pengaturan" label="Pengaturan" />
      <PageHeader
        title="Kamar"
        action={
          <PillButton
            icon={<Plus className="size-4" aria-hidden />}
            onClick={() => {
              setNotice(null);
              setMode({ type: "form" });
            }}
          >
            Tambah Kamar
          </PillButton>
        }
        stats={
          <>
            <StatNumber value={String(active.length)} label="Kamar" />
            <StatNumber value={String(count("terisi"))} label="Terisi" tone="ok" />
            <StatNumber value={String(count("kosong"))} label="Kosong" tone="neutral" />
            <StatNumber value={String(count("perbaikan"))} label="Perbaikan" tone="danger" />
          </>
        }
      />

      {notice && <FormMessage tone="success">{notice}</FormMessage>}

      <FilterBar
        label="Filter kamar"
        onChange={setFilter}
        options={[
          { value: "semua", label: "Semua" },
          { value: "terisi", label: "Terisi", tone: "ok" },
          { value: "kosong", label: "Kosong", tone: "neutral" },
          { value: "perbaikan", label: "Perbaikan", tone: "danger" },
          { value: "nonaktif", label: "Nonaktif" },
        ]}
      />

      {visible.length === 0 ? (
        <div className="rounded-card bg-surface p-5">
          <EmptyState
            icon={<BedDouble className="size-6" aria-hidden />}
            title={rooms.length === 0 ? "Belum ada kamar" : "Tidak ada kamar pada filter ini"}
            description={rooms.length === 0 ? 'Klik "Tambah Kamar" untuk menambah kamar pertama.' : undefined}
          />
        </div>
      ) : (
        floors.map((floor) => {
          const list = visible.filter((r) => r.floor === floor);
          return (
            <section key={floor}>
              <SectionTitle subtitle={`${list.length} kamar`}>Lantai {floor}</SectionTitle>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                {list.map((r) => {
                  const st = ROOM_STATUS[r.status];
                  const tags = [r.roomTypeName ?? "Tanpa tipe", ...r.facilityNames.slice(0, 3)];
                  if (r.facilityNames.length > 3) tags.push(`+${r.facilityNames.length - 3}`);
                  return (
                    <DataCard
                      key={r.id}
                      title={`Kamar ${r.roomNumber}`}
                      subtitle={r.isActive ? `Lantai ${r.floor}` : `Lantai ${r.floor} · Nonaktif`}
                      badge={r.roomNumber}
                      imageUrl={r.photos[0] ? galleryUrl(r.photos[0].path) : undefined}
                      tags={tags}
                      status={{ tone: st.tone, label: st.label }}
                      meta={`${formatRupiah(r.price)}${periodShort(r.pricePeriod)}`}
                      menu={null}
                      footer={
                        <>
                          <button type="button" className={smallBtn} onClick={() => setMode({ type: "form", room: r })}>
                            <Pencil className="size-4" aria-hidden /> Ubah
                          </button>
                          <Link href={`/pengaturan/kamar/${r.id}`} className={smallBtn}>
                            <Camera className="size-4" aria-hidden /> Foto ({r.photos.length})
                          </Link>
                          <button type="button" className={smallBtn} onClick={() => setMode({ type: "toggle", room: r })}>
                            <Power className="size-4" aria-hidden /> {r.isActive ? "Nonaktifkan" : "Aktifkan"}
                          </button>
                        </>
                      }
                    />
                  );
                })}
              </div>
            </section>
          );
        })
      )}

      <Dialog
        open={mode?.type === "form"}
        onClose={() => setMode(null)}
        title={mode?.type === "form" && mode.room ? `Ubah Kamar ${mode.room.roomNumber}` : "Tambah kamar"}
      >
        {mode?.type === "form" && <RoomForm room={mode.room} types={types} facilities={facilities} onDone={done} />}
      </Dialog>

      <Dialog
        open={mode?.type === "toggle"}
        onClose={() => setMode(null)}
        title={mode?.type === "toggle" && mode.room.isActive ? "Nonaktifkan kamar?" : "Aktifkan kamar?"}
        description={mode?.type === "toggle" ? `Kamar ${mode.room.roomNumber}` : undefined}
      >
        {mode?.type === "toggle" && <ToggleRoomForm room={mode.room} onDone={done} onCancel={() => setMode(null)} />}
      </Dialog>
    </div>
  );
}

export function ToggleRoomForm({
  room,
  onDone,
  onCancel,
}: {
  room: RoomRow;
  onDone: (m?: string) => void;
  onCancel: () => void;
}) {
  const [state, action, pending] = useActionState<ActionState, FormData>(toggleRoom, {});
  const called = useRef(false);
  useEffect(() => {
    if (state.ok && !called.current) {
      called.current = true;
      onDone(state.message);
    }
  }, [state, onDone]);
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="id" value={room.id} />
      <input type="hidden" name="active" value={room.isActive ? "false" : "true"} />
      {state.message && !state.ok && <FormMessage tone="error">{state.message}</FormMessage>}
      <p className="text-sm text-muted">
        {room.isActive
          ? "Kamar tidak muncul di denah dan tidak bisa dipilih untuk penghuni baru. Riwayat tetap tersimpan."
          : "Kamar muncul lagi di denah dan bisa dipilih."}
      </p>
      <div className="flex gap-2">
        <PillButton variant="secondary" className="flex-1 bg-bg" onClick={onCancel}>
          Batal
        </PillButton>
        <PillButton type="submit" disabled={pending} className="flex-1">
          {pending ? "Memproses…" : room.isActive ? "Nonaktifkan" : "Aktifkan"}
        </PillButton>
      </div>
    </form>
  );
}
