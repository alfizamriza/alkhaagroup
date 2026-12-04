"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Field, FormMessage, Input, Select } from "@/components/ui/field";
import { PillButton } from "@/components/ui/pill-button";
import { cx } from "@/lib/cx";
import {
  BUSINESS_FILTERS,
  MAX_RANGE_DAYS,
  PERIOD_PRESETS,
  daysInclusive,
  monthLabel,
  periodQuery,
  shiftMonth,
  type ReportPeriod,
} from "@/lib/report-period";

const chip = (active: boolean) =>
  cx(
    "inline-flex min-h-11 shrink-0 items-center rounded-chip px-4 text-sm font-medium transition",
    active ? "bg-surface-dark text-white" : "bg-bg hover:bg-line",
  );

type Props = { period: Pick<ReportPeriod, "preset" | "from" | "to" | "month" | "usaha">; thisMonth: string };

export function PeriodPicker({ period, thisMonth }: Props) {
  const router = useRouter();
  const [mode, setMode] = useState(period.preset);
  const [month, setMonth] = useState(period.month ?? thisMonth);
  const [from, setFrom] = useState(period.from);
  const [to, setTo] = useState(period.to);
  const [error, setError] = useState<string | null>(null);
  const months = Array.from({ length: 36 }, (_, i) => shiftMonth(thisMonth, -i));

  function apply(e: React.FormEvent) {
    e.preventDefault();
    if (mode === "bulan") {
      router.push(`/laporan?${periodQuery({ ...period, preset: "bulan", month })}`);
      return;
    }
    if (!from || !to) return setError("Isi tanggal mulai dan tanggal akhir.");
    if (to < from) return setError("Tanggal akhir tidak boleh lebih awal dari tanggal mulai.");
    if (daysInclusive(from, to) > MAX_RANGE_DAYS) return setError(`Rentang maksimal ${MAX_RANGE_DAYS} hari.`);
    setError(null);
    router.push(`/laporan?${periodQuery({ ...period, preset: "rentang", from, to })}`);
  }

  return (
    <div className="flex flex-col gap-4 rounded-card bg-surface p-5">
      <div className="flex flex-col gap-2">
        <span className="text-xs font-semibold text-muted">Periode</span>
        <div role="group" aria-label="Pilih periode" className="flex gap-2 overflow-x-auto">
          {PERIOD_PRESETS.map((p) =>
            p.value === "bulan-ini" || p.value === "bulan-lalu" ? (
              <Link
                key={p.value}
                href={`/laporan?${periodQuery({ ...period, preset: p.value })}`}
                aria-current={period.preset === p.value ? "page" : undefined}
                className={chip(mode === p.value)}
                onClick={() => setMode(p.value)}
              >
                {p.label}
              </Link>
            ) : (
              <button key={p.value} type="button" aria-pressed={mode === p.value} className={chip(mode === p.value)} onClick={() => setMode(p.value)}>
                {p.label}
              </button>
            ),
          )}
        </div>
      </div>

      {(mode === "bulan" || mode === "rentang") && (
        <form onSubmit={apply} className="flex flex-col gap-3 sm:flex-row sm:items-end" noValidate>
          {mode === "bulan" ? (
            <Field label="Bulan" htmlFor="r-bulan">
              <Select id="r-bulan" value={month} onChange={(e) => setMonth(e.target.value)}>
                {months.map((m) => (
                  <option key={m} value={m}>
                    {monthLabel(m)}
                  </option>
                ))}
              </Select>
            </Field>
          ) : (
            <>
              <Field label="Dari tanggal" htmlFor="r-dari">
                <Input id="r-dari" type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} />
              </Field>
              <Field label="Sampai tanggal" htmlFor="r-sampai">
                <Input id="r-sampai" type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />
              </Field>
            </>
          )}
          <PillButton type="submit" className="sm:mb-0.5">
            Terapkan
          </PillButton>
        </form>
      )}
      {error && <FormMessage tone="error">{error}</FormMessage>}

      <div className="flex flex-col gap-2">
        <span className="text-xs font-semibold text-muted">Usaha</span>
        <nav aria-label="Filter usaha" className="flex gap-2 overflow-x-auto">
          {BUSINESS_FILTERS.map((b) => (
            <Link
              key={b.value}
              href={`/laporan?${periodQuery({ ...period, usaha: b.value })}`}
              aria-current={period.usaha === b.value ? "page" : undefined}
              className={chip(period.usaha === b.value)}
            >
              {b.label}
            </Link>
          ))}
        </nav>
      </div>
    </div>
  );
}
