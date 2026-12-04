"use client";

import Image from "next/image";
import { startTransition, useActionState, useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { FormMessage, Input } from "@/components/ui/field";
import { PillButton } from "@/components/ui/pill-button";
import {
  bookingDates,
  dateChip,
  dateLong,
  hhmm,
  nowJakartaHHMM,
  slotTimes,
  type BookingConfig,
  type PublicBarber,
  type PublicCategory,
  type PublicService,
} from "@/lib/booking-public";
import { cx } from "@/lib/cx";
import { formatRupiah } from "@/lib/format";
import { galleryUrl } from "@/lib/storage";
import { createClient } from "@/lib/supabase/client";
import { submitBooking, type BookingState } from "./actions";

type Props = {
  config: BookingConfig;
  categories: PublicCategory[];
  services: PublicService[];
  barbers: PublicBarber[];
  today: string;
  siteKey: string | null;
};

type Turnstile = {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string;
  reset: (id?: string) => void;
  remove: (id?: string) => void;
};
declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}
const TURNSTILE_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

const option =
  "relative flex cursor-pointer items-center gap-3 rounded-input bg-bg p-3 text-left transition hover:bg-surface has-[:checked]:bg-surface-dark has-[:checked]:text-white has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ink has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-45";

export function BookingForm({ config, categories, services, barbers, today, siteKey }: Props) {
  const [serviceId, setServiceId] = useState("");
  const [barberId, setBarberId] = useState(""); // "" = Siapa saja
  const [date, setDate] = useState(today);
  const [time, setTime] = useState("");
  const [slotsVersion, setSlotsVersion] = useState(0);
  // Last booked_slots answer; "loading" while it belongs to an older date/barber/version.
  const [slotsResult, setSlotsResult] = useState<{ key: string; full: Set<string>; error: boolean } | null>(null);
  const [token, setToken] = useState("");
  const [now, setNow] = useState(() => nowJakartaHHMM());
  const [done, setDone] = useState<null | { service: string; barber: string; date: string; time: string; name: string; phone: string }>(null);

  const [state, dispatch, pending] = useActionState<BookingState, FormData>(submitBooking, {});
  const formRef = useRef<HTMLFormElement>(null);

  // ---------- full slots for the date and barber ----------
  const slotsKey = `${date}|${barberId}|${slotsVersion}`;
  useEffect(() => {
    let alive = true;
    createClient()
      .rpc("booked_slots", { p_date: date, ...(barberId ? { p_barber: barberId } : {}) })
      .then(({ data, error }) => {
        if (!alive) return;
        setSlotsResult({ key: slotsKey, full: new Set((data ?? []).map(hhmm)), error: !!error });
        setNow(nowJakartaHHMM());
      });
    return () => {
      alive = false;
    };
  }, [date, barberId, slotsKey]);
  const slotsState = !slotsResult || slotsResult.key !== slotsKey ? "loading" : slotsResult.error ? "error" : "ready";
  const full = useMemo(() => (slotsState === "ready" && slotsResult ? slotsResult.full : new Set<string>()), [slotsState, slotsResult]);

  const slots = useMemo(() => slotTimes(config).filter((t) => date !== today || t > now), [config, date, today, now]);
  // A chosen time that became full or past no longer counts as chosen.
  const chosenTime = slotsState === "ready" && time && !full.has(time) && slots.includes(time) ? time : "";

  // ---------- Turnstile ----------
  const widgetRef = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | null>(null);
  const [captchaState, setCaptchaState] = useState<"loading" | "ready" | "error">(siteKey ? "loading" : "error");
  useEffect(() => {
    if (!siteKey || done) return;
    let cancelled = false;
    const render = () => {
      if (cancelled || !window.turnstile || !widgetRef.current || widgetId.current) return;
      widgetId.current = window.turnstile.render(widgetRef.current, {
        sitekey: siteKey,
        language: "id",
        callback: (t: string) => setToken(t),
        "expired-callback": () => setToken(""),
        "error-callback": () => {
          setToken("");
          setCaptchaState("error");
        },
      });
      setCaptchaState("ready");
    };
    if (window.turnstile) render();
    else {
      let s = document.querySelector<HTMLScriptElement>(`script[src="${TURNSTILE_SRC}"]`);
      if (!s) {
        s = document.createElement("script");
        s.src = TURNSTILE_SRC;
        s.async = true;
        document.head.appendChild(s);
      }
      s.addEventListener("load", render);
      s.addEventListener("error", () => setCaptchaState("error"));
    }
    return () => {
      cancelled = true;
      if (widgetId.current && window.turnstile) window.turnstile.remove(widgetId.current);
      widgetId.current = null;
      setToken("");
    };
  }, [siteKey, done]);

  const resetCaptcha = useCallback(() => {
    setToken("");
    if (widgetId.current && window.turnstile) window.turnstile.reset(widgetId.current);
  }, []);

  // ---------- result of the action ----------
  const lastState = useRef(state);
  useEffect(() => {
    if (state === lastState.current) return;
    lastState.current = state;
    if (state.ok) {
      const fd = formRef.current ? new FormData(formRef.current) : null;
      setDone({
        service: services.find((s) => s.id === serviceId)?.name ?? "",
        barber: barbers.find((b) => b.id === barberId)?.name ?? "Siapa saja",
        date,
        time: chosenTime,
        name: String(fd?.get("customer_name") ?? ""),
        phone: String(fd?.get("customer_phone") ?? ""),
      });
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    // Tokens are single use: get a new one after every attempt.
    resetCaptcha();
    if (state.slotTaken) {
      setTime("");
      setSlotsVersion((v) => v + 1);
    }
  }, [state, services, barbers, serviceId, barberId, date, chosenTime, resetCaptcha]);

  const missing = !serviceId ? "Pilih layanan." : !chosenTime ? "Pilih jam." : !token ? "Selesaikan verifikasi keamanan." : null;
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (missing || pending) return;
    const fd = new FormData(e.currentTarget);
    startTransition(() => dispatch(fd));
  };

  if (done) {
    return (
      <section className="flex flex-col gap-5 rounded-card bg-surface p-6" aria-labelledby="sukses-title">
        <div className="flex flex-col gap-1">
          <span aria-hidden className="inline-flex size-12 items-center justify-center rounded-full bg-ok/15 text-2xl">
            ✓
          </span>
          <h2 id="sukses-title" className="mt-2 text-2xl font-extrabold tracking-tight">
            Booking terkirim
          </h2>
          <p className="text-sm text-muted">
            Booking Anda menunggu konfirmasi. Barbershop akan menghubungi lewat WhatsApp ke nomor {done.phone}.
          </p>
        </div>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 rounded-input bg-bg p-4 text-sm">
          <dt className="text-muted">Nama</dt>
          <dd className="font-semibold">{done.name}</dd>
          <dt className="text-muted">Layanan</dt>
          <dd className="font-semibold">{done.service}</dd>
          <dt className="text-muted">Tukang cukur</dt>
          <dd className="font-semibold">{done.barber}</dd>
          <dt className="text-muted">Tanggal</dt>
          <dd className="font-semibold">{dateLong(done.date)}</dd>
          <dt className="text-muted">Jam</dt>
          <dd className="font-semibold">{done.time.replace(":", ".")} WIB</dd>
        </dl>
        <p className="text-xs text-muted">Mohon datang 5 menit sebelum jam booking. Bila berhalangan, kabari barbershop lewat WhatsApp.</p>
        <PillButton
          onClick={() => {
            setDone(null);
            setTime("");
            setSlotsVersion((v) => v + 1);
          }}
        >
          Booking lagi
        </PillButton>
      </section>
    );
  }

  const byCategory = [
    ...categories.map((c) => ({ id: c.id, name: c.name, items: services.filter((s) => s.categoryId === c.id) })),
    { id: "lain", name: "Lainnya", items: services.filter((s) => !categories.some((c) => c.id === s.categoryId)) },
  ].filter((g) => g.items.length > 0);
  const fe = state.fieldErrors ?? {};

  return (
    <form ref={formRef} onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      {/* 1. Layanan */}
      <Step n={1} title="Pilih layanan" error={fe.service_id}>
        <div className="flex flex-col gap-4">
          {byCategory.map((g) => (
            <fieldset key={g.id} className="flex flex-col gap-2">
              <legend className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">{g.name}</legend>
              {g.items.map((s) => (
                <label key={s.id} className={option}>
                  <input
                    type="radio"
                    name="service_id"
                    value={s.id}
                    checked={serviceId === s.id}
                    onChange={() => setServiceId(s.id)}
                    className="sr-only"
                  />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="font-semibold">{s.name}</span>
                    {s.description ? <span className="text-xs opacity-70">{s.description}</span> : null}
                  </span>
                  <span className="shrink-0 text-sm font-bold">
                    {s.flexible ? `mulai ${formatRupiah(s.price)}` : formatRupiah(s.price)}
                  </span>
                </label>
              ))}
            </fieldset>
          ))}
        </div>
      </Step>

      {/* 2. Tukang cukur */}
      <Step n={2} title="Pilih tukang cukur" hint="Opsional. Pilih “Siapa saja” bila tidak ada yang khusus." error={fe.barber_id}>
        <fieldset className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <legend className="sr-only">Tukang cukur</legend>
          <label className={cx(option, "flex-col justify-center text-center")}>
            <input type="radio" name="barber_id" value="" checked={barberId === ""} onChange={() => setBarberId("")} className="sr-only" />
            <span aria-hidden className="inline-flex size-14 items-center justify-center rounded-full bg-accent text-lg font-extrabold text-accent-ink">
              ?
            </span>
            <span className="font-semibold">Siapa saja</span>
          </label>
          {barbers.map((b) => (
            <label key={b.id} className={cx(option, "flex-col justify-center text-center")}>
              <input type="radio" name="barber_id" value={b.id} checked={barberId === b.id} onChange={() => setBarberId(b.id)} className="sr-only" />
              {b.photoPath ? (
                <Image src={galleryUrl(b.photoPath)} alt="" width={56} height={56} className="size-14 rounded-full object-cover" />
              ) : (
                <span aria-hidden className="inline-flex size-14 items-center justify-center rounded-full bg-surface text-lg font-extrabold text-ink">
                  {b.name.slice(0, 1).toUpperCase()}
                </span>
              )}
              <span className="font-semibold">{b.name}</span>
            </label>
          ))}
        </fieldset>
      </Step>

      {/* 3. Tanggal */}
      <Step n={3} title="Pilih tanggal" error={fe.booking_date}>
        <fieldset className="-mx-1 flex min-w-0 gap-2 overflow-x-auto px-1 pb-1">
          <legend className="sr-only">Tanggal</legend>
          {bookingDates(today, config.maxDaysAhead).map((d) => {
            const c = dateChip(d);
            return (
              <label key={d} className={cx(option, "min-w-16 shrink-0 flex-col gap-0 px-3 text-center")}>
                <input
                  type="radio"
                  name="booking_date"
                  value={d}
                  checked={date === d}
                  onChange={() => {
                    setDate(d);
                    setTime("");
                  }}
                  className="sr-only"
                  aria-label={d === today ? `Hari ini, ${dateLong(d)}` : dateLong(d)}
                />
                <span className="text-xs opacity-70">{d === today ? "Hari ini" : c.day}</span>
                <span className="font-bold">{c.date}</span>
              </label>
            );
          })}
        </fieldset>
      </Step>

      {/* 4. Jam */}
      <Step
        n={4}
        title="Pilih jam"
        hint={`Jam buka ${config.openTime.replace(":", ".")}–${config.closeTime.replace(":", ".")} WIB.`}
        error={fe.booking_time}
      >
        {slotsState === "loading" ? (
          <div className="grid grid-cols-4 gap-2 sm:grid-cols-6" aria-busy="true" aria-label="Memuat jam tersedia">
            {Array.from({ length: 12 }, (_, i) => (
              <div key={i} className="h-12 animate-pulse rounded-input bg-bg" />
            ))}
          </div>
        ) : slotsState === "error" ? (
          <div role="alert" className="flex flex-col items-start gap-2 text-sm">
            <p className="text-danger">Jam tersedia gagal dimuat.</p>
            <PillButton variant="secondary" onClick={() => setSlotsVersion((v) => v + 1)}>
              Coba lagi
            </PillButton>
          </div>
        ) : slots.length === 0 ? (
          <p className="rounded-input bg-bg p-4 text-sm text-muted">Tidak ada jam tersisa pada tanggal ini. Silakan pilih tanggal lain.</p>
        ) : slots.every((t) => full.has(t)) ? (
          <p className="rounded-input bg-bg p-4 text-sm text-muted">
            Semua jam pada tanggal ini sudah penuh{barberId ? " untuk tukang cukur ini" : ""}. Pilih tanggal{barberId ? " atau tukang cukur" : ""} lain.
          </p>
        ) : (
          <fieldset className="grid grid-cols-4 gap-2 sm:grid-cols-6">
            <legend className="sr-only">Jam</legend>
            {slots.map((t) => {
              const isFull = full.has(t);
              return (
                <label key={t} className={cx(option, "min-h-12 flex-col justify-center gap-0 p-1 text-center")}>
                  <input
                    type="radio"
                    name="booking_time"
                    value={t}
                    checked={chosenTime === t}
                    disabled={isFull}
                    onChange={() => setTime(t)}
                    className="sr-only"
                    aria-label={isFull ? `${t} penuh` : t}
                  />
                  <span className={cx("font-bold", isFull && "line-through")}>{t.replace(":", ".")}</span>
                  {isFull ? <span className="text-[10px] uppercase">Penuh</span> : null}
                </label>
              );
            })}
          </fieldset>
        )}
      </Step>

      {/* 5. Data diri */}
      <Step n={5} title="Data pemesan">
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="customer_name" className="text-sm font-medium">
              Nama
            </label>
            <Input
              id="customer_name"
              name="customer_name"
              autoComplete="name"
              maxLength={80}
              required
              aria-invalid={!!fe.customer_name || undefined}
              aria-describedby={fe.customer_name ? "customer_name-error" : undefined}
            />
            {fe.customer_name ? (
              <p id="customer_name-error" className="text-xs text-danger">
                {fe.customer_name}
              </p>
            ) : null}
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="customer_phone" className="text-sm font-medium">
              Nomor WhatsApp
            </label>
            <Input
              id="customer_phone"
              name="customer_phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              placeholder="0812 3456 7890"
              maxLength={20}
              required
              aria-invalid={!!fe.customer_phone || undefined}
              aria-describedby={fe.customer_phone ? "customer_phone-error" : "customer_phone-hint"}
            />
            {fe.customer_phone ? (
              <p id="customer_phone-error" className="text-xs text-danger">
                {fe.customer_phone}
              </p>
            ) : (
              <p id="customer_phone-hint" className="text-xs text-muted">
                Konfirmasi booking dikirim lewat WhatsApp.
              </p>
            )}
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="notes" className="text-sm font-medium">
              Catatan (opsional)
            </label>
            <textarea
              id="notes"
              name="notes"
              rows={2}
              maxLength={300}
              placeholder="Contoh: rapikan samping saja"
              className="w-full rounded-input bg-bg px-4 py-3 text-sm text-ink outline-none transition placeholder:text-muted focus:bg-surface focus:ring-2 focus:ring-ink"
            />
            {fe.notes ? <p className="text-xs text-danger">{fe.notes}</p> : null}
          </div>
        </div>
      </Step>

      <section className="flex flex-col gap-3 rounded-card bg-surface p-5">
        {siteKey ? (
          <div className="flex flex-col gap-1.5">
            <div ref={widgetRef} className="min-h-[65px]" />
            {captchaState === "error" ? (
              <p role="alert" className="text-xs text-danger">
                Verifikasi keamanan gagal dimuat. Periksa koneksi lalu muat ulang halaman.
              </p>
            ) : null}
          </div>
        ) : (
          <FormMessage tone="error">Booking online belum bisa dipakai. Silakan hubungi barbershop.</FormMessage>
        )}
        {state.message && !state.ok ? <FormMessage tone="error">{state.message}</FormMessage> : null}
        <PillButton type="submit" variant="accent" disabled={!!missing || pending || !siteKey} className="min-h-12 w-full text-base">
          {pending ? "Mengirim…" : "Kirim booking"}
        </PillButton>
        {missing && !pending ? <p className="text-center text-xs text-muted">{missing}</p> : null}
      </section>
    </form>
  );
}

function Step({ n, title, hint, error, children }: { n: number; title: string; hint?: string; error?: string; children: ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-3 rounded-card bg-surface p-5" aria-labelledby={`step-${n}`}>
      <div>
        <h2 id={`step-${n}`} className="flex items-center gap-2 text-base font-bold">
          <span aria-hidden className="inline-flex size-7 items-center justify-center rounded-full bg-surface-dark text-xs font-bold text-white">
            {n}
          </span>
          {title}
        </h2>
        {hint ? <p className="mt-1 text-xs text-muted">{hint}</p> : null}
      </div>
      {children}
      {error ? <p className="text-xs text-danger">{error}</p> : null}
    </section>
  );
}
