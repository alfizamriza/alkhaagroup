"use client";

import { Check } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Field, FormMessage, Input, Select } from "@/components/ui/field";
import { PillButton } from "@/components/ui/pill-button";
import { RupiahInput } from "@/components/ui/rupiah-input";
import { cx } from "@/lib/cx";
import { PERIOD_OPTIONS } from "@/lib/kost";
import { useFormAction } from "@/lib/use-form-action";
import { saveRoom } from "./actions";
import type { FacilityOption, RoomRow, RoomTypeOption } from "./data";

type RoomFormProps = {
  room?: RoomRow;
  types: RoomTypeOption[];
  facilities: FacilityOption[];
  onDone: (message?: string) => void;
};

export function RoomForm({ room, types, facilities, onDone }: RoomFormProps) {
  const [state, onSubmit, pending] = useFormAction(saveRoom);
  const called = useRef(false);
  useEffect(() => {
    if (state.ok && !called.current) {
      called.current = true;
      onDone(state.message);
    }
  }, [state, onDone]);

  // Choosing a type pre-fills price and period from its base price (still editable).
  const [price, setPrice] = useState<string>(room ? String(room.price) : "");
  const [priceKey, setPriceKey] = useState(0);
  const [period, setPeriod] = useState<string>(room?.pricePeriod ?? "bulanan");
  const [checked, setChecked] = useState<Set<string>>(new Set(room?.facilityIds ?? []));
  const err = state.fieldErrors ?? {};
  const occupied = room?.status === "terisi";
  const selectableTypes = types.filter((t) => t.isActive || t.id === room?.roomTypeId);

  const inv = (k: string) => (err[k] ? true : undefined);
  const desc = (k: string) => (err[k] ? `r-${k}-error` : undefined);

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      {room && <input type="hidden" name="id" value={room.id} />}
      {state.message && !state.ok && <FormMessage tone="error">{state.message}</FormMessage>}

      <div className="grid grid-cols-2 gap-3">
        <Field label="Nomor kamar" htmlFor="r-room_number" error={err.room_number}>
          <Input id="r-room_number" name="room_number" defaultValue={room?.roomNumber} inputMode="numeric" autoFocus aria-invalid={inv("room_number")} aria-describedby={desc("room_number")} />
        </Field>
        <Field label="Lantai" htmlFor="r-floor" error={err.floor}>
          <Input id="r-floor" name="floor" defaultValue={room?.floor ?? 1} inputMode="numeric" aria-invalid={inv("floor")} aria-describedby={desc("floor")} />
        </Field>
      </div>

      <Field label="Tipe kamar" htmlFor="r-room_type_id" error={err.room_type_id}>
        <Select
          id="r-room_type_id"
          name="room_type_id"
          defaultValue={room?.roomTypeId ?? ""}
          onChange={(e) => {
            const t = types.find((x) => x.id === e.target.value);
            if (t) {
              setPrice(String(t.basePrice));
              setPriceKey((k) => k + 1);
              setPeriod(t.basePeriod);
            }
          }}
        >
          <option value="">Tanpa tipe</option>
          {selectableTypes.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
              {t.isActive ? "" : " (nonaktif)"}
            </option>
          ))}
        </Select>
      </Field>

      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3">
        <Field label="Harga sewa" htmlFor="r-price" error={err.price}>
          <RupiahInput key={priceKey} id="r-price" name="price" defaultValue={price} aria-invalid={inv("price")} aria-describedby={desc("price")} />
        </Field>
        <Field label="Periode" htmlFor="r-price_period" error={err.price_period}>
          <Select id="r-price_period" name="price_period" value={period} onChange={(e) => setPeriod(e.target.value)} className="w-36">
            {PERIOD_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1.5 text-sm font-medium">Fasilitas</legend>
        {facilities.length === 0 ? (
          <p className="text-xs text-muted">Belum ada fasilitas. Tambahkan di Pengaturan, Fasilitas.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {facilities.map((f) => {
              const on = checked.has(f.id);
              return (
                <label
                  key={f.id}
                  className={cx(
                    "inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-chip px-4 text-sm font-medium transition has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ink",
                    on ? "bg-surface-dark text-white" : "bg-bg text-ink hover:bg-line",
                  )}
                >
                  <input
                    type="checkbox"
                    name="facility_ids"
                    value={f.id}
                    checked={on}
                    onChange={(e) =>
                      setChecked((prev) => {
                        const next = new Set(prev);
                        if (e.target.checked) next.add(f.id);
                        else next.delete(f.id);
                        return next;
                      })
                    }
                    className="sr-only"
                  />
                  {on && <Check className="size-4" aria-hidden />}
                  {f.name}
                </label>
              );
            })}
          </div>
        )}
      </fieldset>

      <div className="grid grid-cols-2 gap-3">
        <Field
          label="Status"
          htmlFor="r-status"
          error={err.status}
          hint={
            occupied
              ? "Terisi: otomatis dari data penghuni."
              : "Terisi diatur otomatis saat penghuni masuk."
          }
        >
          {occupied ? (
            <>
              <input type="hidden" name="status" value="kosong" />
              <Input id="r-status" value="Terisi" disabled readOnly />
            </>
          ) : (
            <Select id="r-status" name="status" defaultValue={room?.status ?? "kosong"}>
              <option value="kosong">Kosong</option>
              <option value="perbaikan">Perbaikan</option>
              {/* Set by the tenants trigger only (CLAUDE.md rule 7). Shown so all statuses are visible. */}
              <option value="terisi" disabled>
                Terisi (otomatis)
              </option>
            </Select>
          )}
        </Field>
        <Field label="Urutan tampil" htmlFor="r-sort_order" error={err.sort_order} hint="Kosongkan: ikut nomor kamar.">
          <Input id="r-sort_order" name="sort_order" defaultValue={room ? String(room.sortOrder) : ""} inputMode="numeric" aria-invalid={inv("sort_order")} aria-describedby={desc("sort_order")} />
        </Field>
      </div>

      <Field label="Deskripsi (opsional)" htmlFor="r-description" error={err.description}>
        <textarea
          id="r-description"
          name="description"
          rows={2}
          defaultValue={room?.description ?? ""}
          className="w-full rounded-input bg-bg px-4 py-3 text-sm outline-none focus:bg-surface focus:ring-2 focus:ring-ink"
        />
      </Field>

      <PillButton type="submit" disabled={pending} className="mt-2 w-full">
        {pending ? "Menyimpan…" : "Simpan kamar"}
      </PillButton>
    </form>
  );
}
