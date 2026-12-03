"use client";

import { ImagePlus, Loader2, Trash2 } from "lucide-react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { ACCEPTED_IMAGE_TYPES, MAX_INPUT_BYTES, compressToWebp } from "@/lib/image-compress";
import { addPhoto, deletePhoto, discardUpload, type PhotoTarget } from "@/lib/photo-actions";
import { GALLERY_BUCKET, galleryUrl, photoFolder } from "@/lib/storage";
import { createClient } from "@/lib/supabase/client";
import { Dialog } from "./dialog";
import { EmptyState } from "./empty-state";
import { FormMessage } from "./field";
import { PillButton } from "./pill-button";

export type Photo = { id: string; path: string };

type PhotoUploaderProps = {
  business: "kost" | "barber";
  refTable: PhotoTarget;
  /** null for a standalone target such as the barbershop gallery. */
  refId: string | null;
  photos: Photo[];
  /** Used in alt text, e.g. "Kamar 3". */
  label: string;
  /** Max photos (also enforced on the server). */
  maxPhotos?: number;
  /** Show delete buttons (the server still checks the role). Default true. */
  canDelete?: boolean;
};

/**
 * Reusable photo manager for the public "gallery" bucket.
 * Upload: compress to WebP in the browser -> upload to <business>/<table>/<id>/<uuid>.webp
 * -> Server Action records the path in media_files (validated server-side).
 */
export function PhotoUploader({ business, refTable, refId, photos, label, maxPhotos, canDelete = true }: PhotoUploaderProps) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<Photo | null>(null);

  const full = maxPhotos !== undefined && photos.length >= maxPhotos;

  async function handleFiles(files: FileList | null) {
    if (!files?.length) return;
    if (maxPhotos !== undefined && photos.length + files.length > maxPhotos) {
      setError(`Maksimal ${maxPhotos} foto. Hapus foto lama dulu.`);
      if (inputRef.current) inputRef.current.value = "";
      return;
    }
    setError(null);
    const supabase = createClient();
    const folder = photoFolder(business, refTable, refId);
    const failures: string[] = [];
    let i = 0;

    for (const file of Array.from(files)) {
      i++;
      setBusy(`Mengunggah ${i} dari ${files.length}…`);
      if (!ACCEPTED_IMAGE_TYPES.includes(file.type)) {
        failures.push(`${file.name}: format harus JPG, PNG, atau WebP.`);
        continue;
      }
      if (file.size > MAX_INPUT_BYTES) {
        failures.push(`${file.name}: ukuran maksimal 10 MB.`);
        continue;
      }
      let blob: Blob;
      try {
        blob = await compressToWebp(file);
      } catch {
        failures.push(`${file.name}: gambar tidak bisa dibaca.`);
        continue;
      }
      const path = `${folder}/${crypto.randomUUID()}.webp`;
      const { error: upErr } = await supabase.storage
        .from(GALLERY_BUCKET)
        .upload(path, blob, { contentType: "image/webp", cacheControl: "31536000" });
      if (upErr) {
        failures.push(`${file.name}: gagal diunggah.`);
        continue;
      }
      const res = await addPhoto({ refTable, refId, path });
      if (!res.ok) {
        await discardUpload({ refTable, refId, path });
        failures.push(`${file.name}: ${res.message ?? "gagal disimpan."}`);
      }
    }

    setBusy(null);
    if (inputRef.current) inputRef.current.value = "";
    if (failures.length) setError(failures.join(" "));
    router.refresh();
  }

  async function confirmDelete() {
    if (!toDelete) return;
    setBusy("Menghapus…");
    const res = await deletePhoto({ mediaId: toDelete.id });
    setBusy(null);
    setToDelete(null);
    if (!res.ok) setError(res.message ?? "Gagal menghapus foto.");
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-4">
      {error && <FormMessage tone="error">{error}</FormMessage>}

      <div className="flex flex-wrap items-center gap-3">
        <PillButton
          icon={busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <ImagePlus className="size-4" aria-hidden />}
          onClick={() => inputRef.current?.click()}
          disabled={!!busy || full}
        >
          {busy ?? (full ? "Foto penuh" : "Unggah Foto")}
        </PillButton>
        <span className="text-xs text-muted">
          {full
            ? `Maksimal ${maxPhotos} foto. Hapus foto lama untuk mengganti.`
            : "JPG, PNG, atau WebP, maksimal 10 MB. Foto dikecilkan otomatis."}
        </span>
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPTED_IMAGE_TYPES.join(",")}
          multiple={maxPhotos === undefined || maxPhotos > 1}
          hidden
          aria-label={`Pilih foto ${label}`}
          onChange={(e) => handleFiles(e.target.files)}
        />
      </div>

      {photos.length === 0 ? (
        <EmptyState icon={<ImagePlus className="size-6" aria-hidden />} title="Belum ada foto" />
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {photos.map((p, idx) => (
            <li key={p.id} className="group relative aspect-[4/3] overflow-hidden rounded-[18px] bg-bg">
              <Image
                src={galleryUrl(p.path)}
                alt={`${label}, foto ${idx + 1}`}
                fill
                sizes="(min-width: 1024px) 25vw, (min-width: 640px) 33vw, 50vw"
                className="object-cover"
              />
              {idx === 0 && maxPhotos !== 1 && (
                <span className="absolute left-2 top-2 rounded-chip bg-accent px-2.5 py-1 text-xs font-semibold text-accent-ink">
                  Sampul
                </span>
              )}
              {canDelete && (
                <button
                  type="button"
                  onClick={() => setToDelete(p)}
                  aria-label={`Hapus foto ${idx + 1}`}
                  className="absolute right-2 top-2 inline-flex size-11 items-center justify-center rounded-full bg-surface-dark/80 text-white hover:bg-black"
                >
                  <Trash2 className="size-4" aria-hidden />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      <Dialog open={!!toDelete} onClose={() => setToDelete(null)} title="Hapus foto?" description={label}>
        <p className="text-sm text-muted">Foto dihapus permanen dari penyimpanan.</p>
        <div className="mt-4 flex gap-2">
          <PillButton variant="secondary" className="flex-1 bg-bg" onClick={() => setToDelete(null)}>
            Batal
          </PillButton>
          <PillButton className="flex-1" onClick={confirmDelete} disabled={!!busy}>
            {busy ?? "Hapus"}
          </PillButton>
        </div>
      </Dialog>
    </div>
  );
}
