"use client";

import { Loader2, QrCode } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Dialog } from "@/components/ui/dialog";
import { formatRupiah } from "@/lib/format";
import { cancelQrisCharge, finalizeQrisTransaction, getQrisStatus, type QrisStatus } from "./qris-actions";

export type QrisOrder = { orderId: string; amount: number; expiry: string | null };

const POLL_MS = 3000; // never faster (spec)

const FINAL_MESSAGE: Record<Exclude<QrisStatus, "pending" | "settlement">, string> = {
  expire: "QR sudah kedaluwarsa. Buat QRIS baru bila pelanggan masih ingin membayar.",
  cancel: "QRIS dibatalkan.",
  deny: "Pembayaran ditolak oleh Midtrans. Buat QRIS baru atau pakai metode lain.",
  failure: "Pembayaran gagal. Buat QRIS baru atau pakai metode lain.",
};

const finalMessage = (status: QrisStatus) =>
  FINAL_MESSAGE[status as keyof typeof FINAL_MESSAGE] ?? "Status QRIS berubah. Tutup panel lalu periksa lagi.";

type Phase =
  | { k: "waiting"; note?: string }
  | { k: "saving" }
  | { k: "saved"; total: number }
  | { k: "final"; message: string }
  | { k: "saveError"; message: string };

function useCountdown(expiry: string | null) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  if (!expiry) return null;
  return Math.max(0, Math.floor((new Date(expiry).getTime() - now) / 1000));
}

export function QrisPanel({
  order,
  onClose,
  onSaved,
}: {
  order: QrisOrder;
  onClose: () => void;
  onSaved: (total: number) => void;
}) {
  const [phase, setPhase] = useState<Phase>({ k: "waiting" });
  const [cancelling, setCancelling] = useState(false);
  const [imgError, setImgError] = useState(false);
  const left = useCountdown(order.expiry);
  const alive = useRef(true);
  // Latest callback without restarting the poll timer when the parent re-renders.
  const savedRef = useRef(onSaved);
  useEffect(() => {
    savedRef.current = onSaved;
  });
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const finalize = useCallback(async () => {
    setPhase({ k: "saving" });
    const res = await finalizeQrisTransaction(order.orderId);
    if (!alive.current) return;
    if (res.ok) {
      setPhase({ k: "saved", total: res.total });
      savedRef.current(res.total);
    } else setPhase({ k: "saveError", message: res.message });
  }, [order.orderId]);

  // Poll every 3 s while waiting; stops on a final status, on save, or when the panel closes.
  useEffect(() => {
    if (phase.k !== "waiting") return;
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;
    const tick = async () => {
      const res = await getQrisStatus(order.orderId);
      if (stopped || !alive.current) return;
      if (res.ok && res.status === "settlement") {
        if (res.finalized) {
          setPhase({ k: "saved", total: res.amount });
          savedRef.current(res.amount);
        } else void finalize();
        return;
      }
      if (res.ok && res.status !== "pending") {
        setPhase({ k: "final", message: finalMessage(res.status) });
        return;
      }
      if (!res.ok) setPhase({ k: "waiting", note: res.message });
      timer = setTimeout(tick, POLL_MS);
    };
    timer = setTimeout(tick, POLL_MS);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [phase.k, order.orderId, finalize]);

  async function cancel() {
    setCancelling(true);
    const res = await cancelQrisCharge(order.orderId);
    if (!alive.current) return;
    setCancelling(false);
    if (!res.ok) return setPhase({ k: "waiting", note: res.message });
    if (res.status === "settlement") return void finalize();
    if (res.status !== "pending") setPhase({ k: "final", message: finalMessage(res.status) });
  }

  const mm = left === null ? null : `${String(Math.floor(left / 60)).padStart(2, "0")}:${String(left % 60).padStart(2, "0")}`;

  return (
    <Dialog open onClose={onClose} title="Bayar dengan QRIS" description="Minta pelanggan memindai kode QR dengan aplikasi e-wallet atau m-banking.">
      <div className="flex flex-col items-center gap-4 text-center" aria-live="polite">
        <p className="text-4xl font-semibold tabular-nums">{formatRupiah(order.amount)}</p>

        {phase.k === "waiting" && (
          <>
            <div className="flex aspect-square w-full max-w-72 items-center justify-center rounded-card bg-white p-3 ring-1 ring-line">
              {imgError ? (
                <p className="px-4 text-sm text-danger">Gambar QR gagal dimuat. Tutup panel lalu buka lagi, atau pakai QRIS biasa dengan foto bukti.</p>
              ) : (
                // eslint-disable-next-line @next/next/no-img-element -- served by our own route, no optimisation wanted
                <img
                  src={`/api/midtrans/qr/${encodeURIComponent(order.orderId)}`}
                  alt={`Kode QR pembayaran ${formatRupiah(order.amount)}`}
                  className="size-full object-contain"
                  onError={() => setImgError(true)}
                />
              )}
            </div>
            <p className="flex items-center gap-2 text-sm text-muted">
              <Loader2 className="size-4 animate-spin" aria-hidden />
              Menunggu pembayaran
              {mm && (left ?? 0) > 0 && (
                <>
                  {" · "}
                  <span className="font-semibold tabular-nums text-ink" aria-label={`Sisa waktu ${mm}`}>
                    {mm}
                  </span>
                </>
              )}
              {left === 0 && " · waktu habis, menunggu konfirmasi"}
            </p>
            {phase.note && (
              <p role="alert" className="text-sm text-danger">
                {phase.note}
              </p>
            )}
            <button
              type="button"
              onClick={cancel}
              disabled={cancelling}
              className="inline-flex min-h-12 w-full items-center justify-center rounded-chip bg-bg px-5 text-sm font-semibold hover:bg-line disabled:opacity-50"
            >
              {cancelling ? "Membatalkan…" : "Batalkan QRIS"}
            </button>
          </>
        )}

        {phase.k === "saving" && (
          <p className="flex items-center gap-2 text-sm font-semibold">
            <Loader2 className="size-4 animate-spin" aria-hidden /> Pembayaran diterima. Menyimpan transaksi…
          </p>
        )}

        {phase.k === "saved" && (
          <div role="status" className="flex w-full flex-col items-center gap-3 rounded-card bg-accent p-5 text-accent-ink">
            <QrCode className="size-8" aria-hidden />
            <p className="font-semibold">Pembayaran QRIS lunas. Transaksi tersimpan.</p>
            <p className="text-sm">Total {formatRupiah(phase.total)}</p>
            <button type="button" onClick={onClose} className="inline-flex min-h-12 w-full items-center justify-center rounded-chip bg-surface-dark px-5 text-sm font-semibold text-white">
              Selesai
            </button>
          </div>
        )}

        {phase.k === "final" && (
          <div role="alert" className="flex w-full flex-col gap-3">
            <p className="text-sm">{phase.message}</p>
            <button type="button" onClick={onClose} className="inline-flex min-h-12 w-full items-center justify-center rounded-chip bg-surface-dark px-5 text-sm font-semibold text-white">
              Tutup
            </button>
          </div>
        )}

        {phase.k === "saveError" && (
          <div role="alert" className="flex w-full flex-col gap-3">
            <p className="text-sm text-danger">Pembayaran sudah lunas, tetapi transaksi belum tersimpan: {phase.message}</p>
            <button type="button" onClick={finalize} className="inline-flex min-h-12 w-full items-center justify-center rounded-chip bg-surface-dark px-5 text-sm font-semibold text-white">
              Coba simpan lagi
            </button>
          </div>
        )}
      </div>
    </Dialog>
  );
}
