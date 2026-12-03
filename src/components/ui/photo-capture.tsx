"use client";

import { Camera, CheckCircle2, Loader2 } from "lucide-react";
import { useRef } from "react";
import { cx } from "@/lib/cx";
import { ACCEPTED_IMAGE_TYPES, MAX_INPUT_BYTES, compressToWebp } from "@/lib/image-compress";
import { MEDIA_BUCKET } from "@/lib/storage";
import { createClient } from "@/lib/supabase/client";

export type CaptureState = {
  status: "idle" | "uploading" | "ready" | "error";
  path?: string;
  /** Object URL of the compressed photo, for a local preview only. */
  preview?: string;
  message?: string;
};

export function releaseCapture(s: CaptureState) {
  if (s.preview) URL.revokeObjectURL(s.preview);
}

/**
 * One photo for the private "media" bucket (payment proof, receipt): camera or file ->
 * WebP in the browser -> <folder>/<uuid>.webp. The server re-checks the folder before saving the path.
 */
export function PhotoCapture({
  folder,
  state,
  onChange,
  label,
  readyLabel,
  variant = "light",
}: {
  folder: string;
  state: CaptureState;
  onChange: (s: CaptureState) => void;
  label: string;
  readyLabel: string;
  variant?: "light" | "dark";
}) {
  const inputRef = useRef<HTMLInputElement>(null);

  async function handle(file: File | undefined) {
    if (inputRef.current) inputRef.current.value = "";
    if (!file) return;
    releaseCapture(state);
    if (!ACCEPTED_IMAGE_TYPES.includes(file.type)) return onChange({ status: "error", message: "Format harus JPG, PNG, atau WebP." });
    if (file.size > MAX_INPUT_BYTES) return onChange({ status: "error", message: "Ukuran foto maksimal 10 MB." });
    onChange({ status: "uploading" });
    let blob: Blob;
    try {
      blob = await compressToWebp(file, 1400, 0.8);
    } catch {
      return onChange({ status: "error", message: "Foto tidak bisa dibaca. Coba ambil ulang." });
    }
    const path = `${folder}/${crypto.randomUUID()}.webp`;
    const { error } = await createClient().storage.from(MEDIA_BUCKET).upload(path, blob, { contentType: "image/webp" });
    if (error) return onChange({ status: "error", message: "Gagal mengunggah foto. Periksa koneksi lalu coba lagi." });
    onChange({ status: "ready", path, preview: URL.createObjectURL(blob) });
  }

  const busy = state.status === "uploading";
  const ready = state.status === "ready";
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-3">
        {state.preview && (
          // Local preview of the compressed photo (object URL), not a storage URL.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={state.preview} alt={`Pratinjau ${label.toLowerCase()}`} className="size-14 shrink-0 rounded-[14px] object-cover" />
        )}
        <button
          type="button"
          disabled={busy}
          onClick={() => inputRef.current?.click()}
          className={cx(
            "inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-chip px-4 text-sm font-semibold transition disabled:opacity-60",
            ready
              ? variant === "dark"
                ? "bg-white/10 text-white hover:bg-white/15"
                : "bg-bg text-ink hover:bg-line"
              : variant === "dark"
                ? "bg-accent text-accent-ink hover:brightness-95"
                : "bg-surface-dark text-white hover:bg-black",
          )}
        >
          {busy ? (
            <Loader2 className="size-4 animate-spin" aria-hidden />
          ) : ready ? (
            <CheckCircle2 className="size-4" aria-hidden />
          ) : (
            <Camera className="size-4" aria-hidden />
          )}
          {busy ? "Mengunggah…" : ready ? `${readyLabel} · Ambil ulang` : label}
        </button>
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="sr-only"
          tabIndex={-1}
          aria-label={label}
          onChange={(e) => handle(e.target.files?.[0])}
        />
      </div>
      {state.status === "error" && (
        <p role="alert" className="rounded-input bg-white px-3 py-2 text-xs font-medium text-danger">
          {state.message}
        </p>
      )}
    </div>
  );
}
