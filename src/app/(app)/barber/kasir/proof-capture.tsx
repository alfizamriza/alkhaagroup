"use client";

import { Camera, CheckCircle2, Loader2 } from "lucide-react";
import { useRef } from "react";
import { ACCEPTED_IMAGE_TYPES, MAX_INPUT_BYTES, compressToWebp } from "@/lib/image-compress";
import { MEDIA_BUCKET, proofFolder } from "@/lib/storage";
import { createClient } from "@/lib/supabase/client";
import { cx } from "@/lib/cx";

export type ProofState = {
  status: "idle" | "uploading" | "ready" | "error";
  path?: string;
  /** Object URL of the compressed photo, for a local preview only. */
  preview?: string;
  message?: string;
};

export function releaseProof(s: ProofState) {
  if (s.preview) URL.revokeObjectURL(s.preview);
}

/**
 * Payment proof photo: camera capture -> WebP in the browser -> private "media" bucket at
 * barber/proofs/<userId>/<uuid>.webp. The server re-checks the prefix before saving.
 */
export function ProofCapture({
  userId,
  state,
  onChange,
}: {
  userId: string;
  state: ProofState;
  onChange: (s: ProofState) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const preview = state.preview;

  async function handle(file: File | undefined) {
    if (inputRef.current) inputRef.current.value = "";
    if (!file) return;
    releaseProof(state);
    if (!ACCEPTED_IMAGE_TYPES.includes(file.type)) return onChange({ status: "error", message: "Format harus JPG, PNG, atau WebP." });
    if (file.size > MAX_INPUT_BYTES) return onChange({ status: "error", message: "Ukuran foto maksimal 10 MB." });
    onChange({ status: "uploading" });
    let blob: Blob;
    try {
      blob = await compressToWebp(file, 1400, 0.8);
    } catch {
      return onChange({ status: "error", message: "Foto tidak bisa dibaca. Coba ambil ulang." });
    }
    const path = `${proofFolder(userId)}/${crypto.randomUUID()}.webp`;
    const { error } = await createClient().storage.from(MEDIA_BUCKET).upload(path, blob, { contentType: "image/webp" });
    if (error) return onChange({ status: "error", message: "Gagal mengunggah bukti. Periksa koneksi lalu coba lagi." });
    onChange({ status: "ready", path, preview: URL.createObjectURL(blob) });
  }

  const busy = state.status === "uploading";
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-3">
        {preview && (
          // Local preview of the compressed photo (object URL), not a storage URL.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={preview} alt="Pratinjau bukti bayar" className="size-14 shrink-0 rounded-[14px] object-cover" />
        )}
        <button
          type="button"
          disabled={busy}
          onClick={() => inputRef.current?.click()}
          className={cx(
            "inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-chip px-4 text-sm font-semibold transition disabled:opacity-60",
            state.status === "ready" ? "bg-white/10 text-white hover:bg-white/15" : "bg-accent text-accent-ink hover:brightness-95",
          )}
        >
          {busy ? (
            <Loader2 className="size-4 animate-spin" aria-hidden />
          ) : state.status === "ready" ? (
            <CheckCircle2 className="size-4" aria-hidden />
          ) : (
            <Camera className="size-4" aria-hidden />
          )}
          {busy ? "Mengunggah bukti…" : state.status === "ready" ? "Bukti siap · Ambil ulang" : "Foto bukti bayar"}
        </button>
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="sr-only"
          aria-label="Ambil foto bukti bayar"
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
