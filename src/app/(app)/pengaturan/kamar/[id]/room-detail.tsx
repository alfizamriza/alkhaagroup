"use client";

import { Pencil } from "lucide-react";
import { useState } from "react";
import { BackLink } from "@/components/master/back-link";
import { Card, SectionTitle } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { FormMessage } from "@/components/ui/field";
import { PageHeader } from "@/components/ui/page-header";
import { PhotoUploader } from "@/components/ui/photo-uploader";
import { PillButton } from "@/components/ui/pill-button";
import { StatusDot } from "@/components/ui/status-dot";
import { Tag } from "@/components/ui/chip";
import { formatRupiah } from "@/lib/format";
import { PERIOD_LABEL, ROOM_STATUS } from "@/lib/kost";
import type { FacilityOption, RoomRow, RoomTypeOption } from "../data";
import { RoomForm } from "../room-form";

export function RoomDetail({
  room,
  types,
  facilities,
}: {
  room: RoomRow;
  types: RoomTypeOption[];
  facilities: FacilityOption[];
}) {
  const [editing, setEditing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const st = ROOM_STATUS[room.status];

  return (
    <div className="flex flex-col gap-6">
      <BackLink href="/pengaturan/kamar" label="Semua kamar" />
      <PageHeader
        title={`Kamar ${room.roomNumber}`}
        action={
          <PillButton icon={<Pencil className="size-4" aria-hidden />} onClick={() => setEditing(true)}>
            Ubah Kamar
          </PillButton>
        }
      />
      {notice && <FormMessage tone="success">{notice}</FormMessage>}

      <div className="grid gap-6 lg:grid-cols-[340px_minmax(0,1fr)]">
        <Card className="flex flex-col gap-4 self-start">
          <SectionTitle>Data kamar</SectionTitle>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
            <dt className="text-muted">Lantai</dt>
            <dd className="font-medium">{room.floor}</dd>
            <dt className="text-muted">Tipe</dt>
            <dd className="font-medium">{room.roomTypeName ?? "Tanpa tipe"}</dd>
            <dt className="text-muted">Harga</dt>
            <dd className="font-medium tabular-nums">
              {formatRupiah(room.price)}
              <span className="block text-xs font-normal text-muted">{PERIOD_LABEL[room.pricePeriod]}</span>
            </dd>
            <dt className="text-muted">Status</dt>
            <dd>
              <StatusDot tone={st.tone} label={st.label} />
            </dd>
            <dt className="text-muted">Aktif</dt>
            <dd className="font-medium">{room.isActive ? "Ya" : "Tidak"}</dd>
          </dl>
          <div>
            <p className="mb-2 text-sm text-muted">Fasilitas</p>
            {room.facilityNames.length ? (
              <div className="flex flex-wrap gap-1.5">
                {room.facilityNames.map((f) => (
                  <Tag key={f}>{f}</Tag>
                ))}
              </div>
            ) : (
              <p className="text-sm">Belum ada fasilitas.</p>
            )}
          </div>
          {room.description && <p className="text-sm text-muted">{room.description}</p>}
        </Card>

        <Card>
          <SectionTitle subtitle="Foto pertama dipakai sebagai sampul">Foto kamar</SectionTitle>
          <PhotoUploader business="kost" refTable="rooms" refId={room.id} photos={room.photos} label={`Kamar ${room.roomNumber}`} />
        </Card>
      </div>

      <Dialog open={editing} onClose={() => setEditing(false)} title={`Ubah Kamar ${room.roomNumber}`}>
        {editing && (
          <RoomForm
            room={room}
            types={types}
            facilities={facilities}
            onDone={(m) => {
              setEditing(false);
              if (m) setNotice(m);
            }}
          />
        )}
      </Dialog>
    </div>
  );
}
