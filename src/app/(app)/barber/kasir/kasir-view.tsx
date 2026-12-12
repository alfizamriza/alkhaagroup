"use client";

import { CalendarCheck, Minus, Plus, QrCode, ShoppingBag, Trash2, UserRound, X } from "lucide-react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useCallback, useMemo, useState, useTransition } from "react";
import { Chip } from "@/components/ui/chip";
import { EmptyState } from "@/components/ui/empty-state";
import { cx } from "@/lib/cx";
import { formatRupiah } from "@/lib/format";
import { galleryUrl, proofFolder } from "@/lib/storage";
import { saveTransaction } from "./actions";
import { createQrisCharge, finalizeQrisTransaction } from "./qris-actions";
import { QrisPanel, type QrisOrder } from "./qris-panel";
import { PhotoCapture, releaseCapture, type CaptureState } from "@/components/ui/photo-capture";
import type { CustomerPick } from "../pelanggan/actions";
import { CustomerPicker } from "./customer-picker";

export type KasirCatalog = {
  barbers: { id: string; name: string; photoPath: string | null }[];
  categories: { id: string; name: string }[];
  services: {
    id: string;
    categoryId: string;
    name: string;
    description: string | null;
    price: number;
    isFlexible: boolean;
    isAddon: boolean;
  }[];
  /** gateway: QRIS through Midtrans (no proof photo; the payment is confirmed by Midtrans). */
  payments: { id: string; name: string; requiresProof: boolean; gateway: boolean }[];
};

/** The caller's own QRIS orders that still need attention. */
export type OpenQris = { orderId: string; amount: number; expiry: string | null; status: "pending" | "settlement"; barberName: string; fromBooking: boolean };

export type FromBooking = {
  id: string;
  customerName: string;
  /** Normalized booking number (62…), or null when it is not a valid WhatsApp number. */
  customerPhone: string | null;
  /** Saved customer with the booking's number, if any. */
  customer: CustomerPick | null;
  label: string;
  barberId: string | null;
  serviceId: string | null;
};

/** priceDigits only matters for flexible-price services (the database ignores it for the others). */
type CartLine = { serviceId: string; qty: number; priceDigits: string };

const fmt = new Intl.NumberFormat("id-ID");
const MAX_QTY = 99;

export function KasirView({
  catalog,
  userId,
  fromBooking,
  bookingError,
  openQris = [],
}: {
  catalog: KasirCatalog;
  userId: string;
  fromBooking: FromBooking | null;
  bookingError: string | null;
  openQris?: OpenQris[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const bookedService = fromBooking?.serviceId ? catalog.services.find((s) => s.id === fromBooking.serviceId) : undefined;
  const [booking, setBooking] = useState<FromBooking | null>(fromBooking);
  const [barberId, setBarberId] = useState<string | null>(fromBooking?.barberId ?? null);
  const [categoryId, setCategoryId] = useState<string | null>(bookedService?.categoryId ?? catalog.categories[0]?.id ?? null);
  const [cart, setCart] = useState<CartLine[]>(
    bookedService ? [{ serviceId: bookedService.id, qty: 1, priceDigits: String(bookedService.price) }] : [],
  );
  const [paymentId, setPaymentId] = useState<string | null>(null);
  const [customer, setCustomer] = useState(fromBooking?.customer ? "" : (fromBooking?.customerName ?? ""));
  const [customerPick, setCustomerPick] = useState<CustomerPick | null>(fromBooking?.customer ?? null);
  const [proof, setProof] = useState<CaptureState>({ status: "idle" });
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ total: number; barber: string; fromBooking: boolean; qris?: boolean } | null>(null);
  // reopened: a QR from the "perlu diselesaikan" list; saving it must not clear the current cart.
  const [qris, setQris] = useState<(QrisOrder & { reopened?: { fromBooking: boolean; barberName: string } }) | null>(null);
  const [recovering, setRecovering] = useState<string | null>(null);

  const serviceById = useMemo(() => new Map(catalog.services.map((s) => [s.id, s])), [catalog.services]);
  const payment = catalog.payments.find((p) => p.id === paymentId);
  const isQris = !!payment?.gateway;
  const needsProof = !!payment?.requiresProof && !isQris;
  const barber = catalog.barbers.find((b) => b.id === barberId);
  const qtyOf = (id: string) => cart.find((l) => l.serviceId === id)?.qty ?? 0;
  const itemCount = cart.reduce((n, l) => n + l.qty, 0);

  // Preview only. The saved total comes back from the database (trigger refresh_transaction_total).
  const previewTotal = cart.reduce((sum, l) => {
    const s = serviceById.get(l.serviceId);
    if (!s) return sum;
    const unit = s.isFlexible ? Number(l.priceDigits || 0) : s.price;
    return sum + unit * l.qty;
  }, 0);

  const touch = () => {
    setError(null);
    setSaved(null);
  };
  const add = (id: string) => {
    touch();
    setCart((c) => {
      const line = c.find((l) => l.serviceId === id);
      if (line) return c.map((l) => (l.serviceId === id ? { ...l, qty: Math.min(MAX_QTY, l.qty + 1) } : l));
      return [...c, { serviceId: id, qty: 1, priceDigits: String(serviceById.get(id)?.price ?? "") }];
    });
  };
  const setQty = (id: string, qty: number) => {
    touch();
    setCart((c) => (qty <= 0 ? c.filter((l) => l.serviceId !== id) : c.map((l) => (l.serviceId === id ? { ...l, qty: Math.min(MAX_QTY, qty) } : l))));
  };
  const setPrice = (id: string, raw: string) => {
    touch();
    const digits = raw.replace(/\D/g, "").slice(0, 10);
    setCart((c) => c.map((l) => (l.serviceId === id ? { ...l, priceDigits: digits } : l)));
  };

  const problem = !barberId
    ? "Pilih tukang cukur."
    : cart.length === 0
      ? "Pilih minimal satu layanan."
      : cart.some((l) => serviceById.get(l.serviceId)?.isFlexible && !(Number(l.priceDigits) > 0))
        ? "Isi harga untuk layanan berharga fleksibel."
        : !paymentId
          ? "Pilih metode bayar."
          : needsProof && proof.status !== "ready"
            ? "Ambil foto bukti bayar dulu."
            : null;

  const itemsPayload = () =>
    cart.map((l) => {
      const s = serviceById.get(l.serviceId);
      return { serviceId: l.serviceId, qty: l.qty, ...(s?.isFlexible ? { price: Number(l.priceDigits) } : {}) };
    });

  // After a saved transaction (cash/manual proof, or a paid QRIS): clear the form.
  const afterSave = useCallback(
    (total: number, viaQris: boolean) => {
      setSaved({ total, barber: barber?.name ?? "", fromBooking: !!booking, qris: viaQris });
      if (booking) {
        setBooking(null);
        router.replace("/barber/kasir", { scroll: false });
      }
      setCart([]);
      setPaymentId(null);
      setCustomer("");
      setCustomerPick(null);
      setProof((p) => {
        releaseCapture(p);
        return { status: "idle" };
      });
      router.refresh();
    },
    [barber?.name, booking, router],
  );

  function startQris() {
    if (problem || !barberId) return setError(problem);
    setError(null);
    startTransition(async () => {
      const res = await createQrisCharge({
        barberId,
        customerName: customerPick ? undefined : customer.trim() || undefined,
        customerId: customerPick?.id,
        bookingId: booking?.id,
        items: itemsPayload(),
      });
      if (!res.ok) return setError(res.message);
      setQris({ orderId: res.orderId, amount: res.amount, expiry: res.expiry });
    });
  }

  async function recover(o: OpenQris) {
    setRecovering(o.orderId);
    const res = await finalizeQrisTransaction(o.orderId);
    setRecovering(null);
    if (!res.ok) return setError(res.message);
    setSaved({ total: res.total, barber: o.barberName, fromBooking: o.fromBooking, qris: true });
    router.refresh();
  }

  function save() {
    if (isQris) return startQris();
    if (problem || !barberId || !paymentId) return setError(problem);
    setError(null);
    startTransition(async () => {
      const res = await saveTransaction({
        barberId,
        paymentMethodId: paymentId,
        customerName: customerPick ? undefined : customer.trim() || undefined,
        customerId: customerPick?.id,
        proofPath: needsProof || proof.status === "ready" ? proof.path : undefined,
        bookingId: booking?.id,
        items: itemsPayload(),
      });
      if (!res.ok) return setError(res.message);
      afterSave(res.total, false);
    });
  }

  const visibleServices = catalog.services.filter((s) => s.categoryId === categoryId);

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
      <div className="flex min-w-0 flex-col gap-6">
        {bookingError && (
          <p role="alert" className="rounded-input bg-surface px-4 py-3 text-sm font-medium text-danger">
            {bookingError}
          </p>
        )}
        {booking && (
          <div className="flex items-center gap-3 rounded-card bg-accent p-4 text-accent-ink" role="status">
            <CalendarCheck className="size-5 shrink-0" aria-hidden />
            <p className="min-w-0 flex-1 text-sm">
              <span className="block font-semibold">Dari booking</span>
              {booking.label}
              {!booking.barberId && " · pilih tukang cukur"}
              {!booking.serviceId && " · layanan booking tidak aktif, pilih layanan"}
            </p>
            <Link
              href="/barber/kasir"
              onClick={() => setBooking(null)}
              className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-chip bg-white/60 px-3 text-xs font-semibold hover:bg-white"
            >
              <X className="size-4" aria-hidden /> Lepas booking
            </Link>
          </div>
        )}
        {/* 1. Barber */}
        <section aria-labelledby="pilih-tukang">
          <h2 id="pilih-tukang" className="mb-3 text-base font-semibold">
            1. Tukang cukur
          </h2>
          {catalog.barbers.length === 0 ? (
            <div className="rounded-card bg-surface p-5">
              <EmptyState icon={<UserRound className="size-6" aria-hidden />} title="Belum ada tukang cukur aktif" description="Minta Super Admin menambahkan tukang cukur." />
            </div>
          ) : (
            <div role="radiogroup" aria-label="Tukang cukur" className="flex gap-3 overflow-x-auto pb-1">
              {catalog.barbers.map((b) => {
                const on = b.id === barberId;
                return (
                  <button
                    key={b.id}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => {
                      touch();
                      setBarberId(b.id);
                    }}
                    className={cx(
                      "flex min-h-16 shrink-0 items-center gap-3 rounded-chip py-2 pl-2 pr-5 text-left text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink",
                      on ? "bg-surface-dark text-white" : "bg-surface hover:bg-white/70",
                    )}
                  >
                    <span className={cx("relative inline-flex size-12 items-center justify-center overflow-hidden rounded-full", on ? "bg-white/10" : "bg-bg")}>
                      {b.photoPath ? (
                        <Image src={galleryUrl(b.photoPath)} alt="" fill sizes="48px" className="object-cover" />
                      ) : (
                        <span aria-hidden>{b.name.slice(0, 1).toUpperCase()}</span>
                      )}
                    </span>
                    {b.name}
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* 2. Services */}
        <section aria-labelledby="pilih-layanan">
          <h2 id="pilih-layanan" className="mb-3 text-base font-semibold">
            2. Layanan
          </h2>
          <div role="group" aria-label="Kategori layanan" className="mb-4 flex gap-2 overflow-x-auto pb-1">
            {catalog.categories.map((c) => (
              <Chip key={c.id} selected={c.id === categoryId} className="shrink-0" onClick={() => setCategoryId(c.id)}>
                {c.name}
              </Chip>
            ))}
          </div>
          {visibleServices.length === 0 ? (
            <div className="rounded-card bg-surface p-5">
              <EmptyState title="Belum ada layanan aktif" />
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3">
              {visibleServices.map((s) => {
                const q = qtyOf(s.id);
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => add(s.id)}
                    aria-label={`Tambah ${s.name}${q ? `, sudah ${q} di keranjang` : ""}`}
                    className={cx(
                      "relative flex min-h-32 flex-col justify-between gap-3 rounded-card p-4 text-left transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink active:scale-[0.98]",
                      q ? "bg-accent text-accent-ink" : "bg-surface hover:bg-white/70",
                    )}
                  >
                    {q > 0 && (
                      <span className="absolute right-3 top-3 inline-flex size-8 items-center justify-center rounded-full bg-surface-dark text-sm font-semibold text-white" aria-hidden>
                        {q}
                      </span>
                    )}
                    <span className="pr-9">
                      <span className="block font-semibold leading-tight">{s.name}</span>
                      {s.description && (
                        <span className={cx("mt-1 line-clamp-2 block text-xs", q ? "text-accent-ink/70" : "text-muted")}>{s.description}</span>
                      )}
                    </span>
                    <span className="flex flex-wrap items-end justify-between gap-1">
                      <span className="text-base font-semibold tabular-nums">
                        {s.isFlexible && <span className="text-xs font-normal">mulai </span>}
                        {formatRupiah(s.price)}
                      </span>
                      {s.isAddon && <span className={cx("rounded-chip px-2 py-0.5 text-[11px] font-semibold", q ? "bg-white/50" : "bg-bg")}>Add-on</span>}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* 3. Cart (dark panel) */}
      <aside id="keranjang" aria-label="Keranjang" className="flex scroll-mt-4 flex-col gap-5 self-start rounded-card bg-surface-dark p-5 text-white lg:sticky lg:top-4">
        <div className="rounded-[20px] bg-accent p-4 text-accent-ink">
          <p className="text-xs text-accent-ink/70">{barber ? `Tukang cukur: ${barber.name}` : "Belum pilih tukang cukur"}</p>
          <p className="mt-1 text-3xl font-semibold tabular-nums">{formatRupiah(previewTotal)}</p>
          <p className="text-xs text-accent-ink/70">Pratinjau total · {itemCount} item. Total resmi dihitung sistem saat disimpan.</p>
        </div>

        {saved && (
          <p role="status" className="rounded-[18px] bg-white/10 p-3 text-sm">
            Transaksi {saved.barber} tersimpan{saved.qris ? " (QRIS Midtrans lunas)" : ""}. Total <strong className="tabular-nums">{formatRupiah(saved.total)}</strong>.
            {saved.fromBooking && " Booking ditandai selesai."}
          </p>
        )}

        {openQris.length > 0 && (
          <section aria-labelledby="qris-terbuka" className="flex flex-col gap-2 rounded-[18px] bg-white/5 p-3">
            <h3 id="qris-terbuka" className="flex items-center gap-2 text-sm font-semibold">
              <QrCode className="size-4" aria-hidden /> QRIS Midtrans yang perlu diselesaikan
            </h3>
            <ul className="flex flex-col gap-2">
              {openQris.map((o) => (
                <li key={o.orderId} className="flex items-center justify-between gap-2 text-sm">
                  <span className="min-w-0">
                    <span className="block font-semibold tabular-nums">{formatRupiah(o.amount)}</span>
                    <span className="text-xs text-white/60">
                      {o.barberName} · {o.status === "settlement" ? "lunas, belum tersimpan" : "menunggu pembayaran"}
                      {o.fromBooking && " · dari booking"}
                    </span>
                  </span>
                  {o.status === "settlement" ? (
                    <button
                      type="button"
                      onClick={() => recover(o)}
                      disabled={recovering !== null}
                      aria-label={`Simpan transaksi QRIS ${formatRupiah(o.amount)}`}
                      className="inline-flex min-h-11 shrink-0 items-center rounded-chip bg-accent px-4 text-xs font-semibold text-accent-ink disabled:opacity-50"
                    >
                      {recovering === o.orderId ? "Menyimpan…" : "Simpan transaksi"}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        setQris({ orderId: o.orderId, amount: o.amount, expiry: o.expiry, reopened: { fromBooking: o.fromBooking, barberName: o.barberName } })
                      }
                      aria-label={`Buka QRIS ${formatRupiah(o.amount)}`}
                      className="inline-flex min-h-11 shrink-0 items-center rounded-chip bg-white/10 px-4 text-xs font-semibold hover:bg-white/15"
                    >
                      Buka QR
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}

        {cart.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-4 text-center text-sm text-white/60">
            <ShoppingBag className="size-6" aria-hidden />
            Ketuk layanan untuk menambah ke keranjang.
          </div>
        ) : (
          <ul className="flex flex-col gap-3">
            {cart.map((l) => {
              const s = serviceById.get(l.serviceId);
              if (!s) return null;
              const unit = s.isFlexible ? Number(l.priceDigits || 0) : s.price;
              return (
                <li key={l.serviceId} className="flex flex-col gap-2 rounded-[18px] bg-white/5 p-3">
                  <div className="flex items-start justify-between gap-2">
                    <span className="min-w-0 text-sm font-semibold">{s.name}</span>
                    <span className="shrink-0 text-sm font-semibold tabular-nums">{formatRupiah(unit * l.qty)}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button type="button" onClick={() => setQty(l.serviceId, l.qty - 1)} aria-label={l.qty === 1 ? `Hapus ${s.name}` : `Kurangi ${s.name}`} className="inline-flex size-11 items-center justify-center rounded-full bg-white/10 hover:bg-white/15">
                      {l.qty === 1 ? <Trash2 className="size-4" aria-hidden /> : <Minus className="size-4" aria-hidden />}
                    </button>
                    <span className="w-8 text-center text-base font-semibold tabular-nums" aria-label={`Jumlah ${l.qty}`}>
                      {l.qty}
                    </span>
                    <button type="button" onClick={() => setQty(l.serviceId, l.qty + 1)} aria-label={`Tambah ${s.name}`} className="inline-flex size-11 items-center justify-center rounded-full bg-white/10 hover:bg-white/15">
                      <Plus className="size-4" aria-hidden />
                    </button>
                    {s.isFlexible ? (
                      <label className="ml-auto flex min-w-0 flex-1 items-center gap-2 rounded-input bg-white px-3 text-ink focus-within:ring-2 focus-within:ring-accent">
                        <span className="text-xs text-muted">Rp</span>
                        <input
                          value={l.priceDigits ? fmt.format(Number(l.priceDigits)) : ""}
                          onChange={(e) => setPrice(l.serviceId, e.target.value)}
                          inputMode="numeric"
                          aria-label={`Harga ${s.name}`}
                          className="min-h-11 w-full min-w-0 bg-transparent text-sm font-semibold tabular-nums outline-none"
                        />
                      </label>
                    ) : (
                      <span className="ml-auto text-xs text-white/60 tabular-nums">@ {formatRupiah(s.price)}</span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-semibold">3. Metode bayar</legend>
          <div className="flex flex-wrap gap-2">
            {catalog.payments.map((p) => (
              <Chip
                key={p.id}
                selected={p.id === paymentId}
                selectedStyle="accent"
                className={p.id === paymentId ? undefined : "bg-white/10 text-white hover:bg-white/15"}
                onClick={() => {
                  touch();
                  setPaymentId(p.id);
                }}
              >
                {p.name}
              </Chip>
            ))}
          </div>
          {isQris && <p className="mt-2 text-xs text-white/70">Tanpa foto bukti. QR muncul setelah tombol ditekan; transaksi tersimpan otomatis saat pembayaran lunas.</p>}
          {needsProof && (
            <div className="mt-2">
              <p className="mb-2 text-xs text-white/70">{payment?.name} wajib disertai foto bukti bayar.</p>
              <PhotoCapture
                folder={proofFolder(userId)}
                state={proof}
                onChange={(s) => {
                  setError(null);
                  setProof(s);
                }}
                label="Foto bukti bayar"
                readyLabel="Bukti siap"
                variant="dark"
              />
            </div>
          )}
        </fieldset>

        <CustomerPicker
          value={customerPick}
          name={customer}
          onPick={(c) => {
            touch();
            setCustomerPick(c);
            if (c) setCustomer("");
          }}
          onName={(v) => {
            touch();
            setCustomer(v);
          }}
          suggestion={booking && !customerPick ? { name: booking.customerName, phone: booking.customerPhone } : null}
        />

        {error && (
          <p role="alert" className="rounded-input bg-white px-3 py-2 text-sm font-medium text-danger">
            {error}
          </p>
        )}

        <button
          type="button"
          onClick={save}
          disabled={pending || !!problem || proof.status === "uploading"}
          className="inline-flex min-h-14 items-center justify-center rounded-chip bg-accent px-5 text-base font-semibold text-accent-ink transition hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {pending ? (isQris ? "Membuat QRIS…" : "Menyimpan…") : isQris ? `Buat QRIS · ${formatRupiah(previewTotal)}` : "Simpan Transaksi"}
        </button>
        {problem && !pending && <p className="-mt-3 text-center text-xs text-white/60">{problem}</p>}
      </aside>

      {qris && (
        <QrisPanel
          order={qris}
          onClose={() => {
            setQris(null);
            router.refresh();
          }}
          onSaved={(total) => {
            const reopened = qris.reopened;
            if (!reopened) return afterSave(total, true);
            setSaved({ total, barber: reopened.barberName, fromBooking: reopened.fromBooking, qris: true });
            router.refresh();
          }}
        />
      )}

      {/* Mobile: total bar that jumps to the cart */}
      {cart.length > 0 && (
        <a
          href="#keranjang"
          className="fixed inset-x-3 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-20 flex min-h-14 items-center justify-between gap-3 rounded-chip bg-surface-dark px-5 text-white shadow-[0_4px_24px_rgba(0,0,0,0.2)] lg:hidden"
        >
          <span className="text-sm">{itemCount} item</span>
          <span className="font-semibold tabular-nums">{formatRupiah(previewTotal)} · Keranjang</span>
        </a>
      )}
    </div>
  );
}
