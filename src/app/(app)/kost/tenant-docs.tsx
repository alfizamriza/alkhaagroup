"use client";

import { FileText, Loader2, Trash2, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Card, SectionTitle } from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { FormMessage } from "@/components/ui/field";
import { PillButton } from "@/components/ui/pill-button";
import { formatDate } from "@/lib/format";
import { ACCEPTED_IMAGE_TYPES, MAX_INPUT_BYTES, compressToWebp } from "@/lib/image-compress";
import { MAX_PDF_BYTES, TENANT_DOC_TYPES, type TenantDocType } from "@/lib/kost";
import { MEDIA_BUCKET, tenantDocsFolder } from "@/lib/storage";
import { createClient } from "@/lib/supabase/client";
import { addTenantDoc, deleteTenantDoc } from "./actions";
import type { TenantDoc } from "./data";

/**
 * Tenant documents in the private "media" bucket: images -> WebP, PDF as-is, at kost/docs/<tenantId>/<uuid>.
 * Shown through short-lived signed URLs made on the server. Delete: Super Admin only (server + RLS).
 */
export function TenantDocs({ tenantId, docs, canDelete }: { tenantId: string; docs: TenantDoc[]; canDelete: boolean }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [docType, setDocType] = useState<TenantDocType>("ktp");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<TenantDoc | null>(null);

  async function upload(file: File | undefined) {
    if (inputRef.current) inputRef.current.value = "";
    if (!file) return;
    setError(null);
    setNotice(null);
    const isPdf = file.type === "application/pdf";
    if (!isPdf && !ACCEPTED_IMAGE_TYPES.includes(file.type)) return setError("Format harus JPG, PNG, WebP, atau PDF.");
    if (file.size > (isPdf ? MAX_PDF_BYTES : MAX_INPUT_BYTES)) return setError("Ukuran file maksimal 10 MB.");
    setBusy("Mengunggah…");
    let body: Blob = file;
    if (!isPdf) {
      try {
        body = await compressToWebp(file);
      } catch {
        setBusy(null);
        return setError("Gambar tidak bisa dibaca.");
      }
    }
    const path = `${tenantDocsFolder(tenantId)}/${crypto.randomUUID()}.${isPdf ? "pdf" : "webp"}`;
    const { error: upErr } = await createClient()
      .storage.from(MEDIA_BUCKET)
      .upload(path, body, { contentType: isPdf ? "application/pdf" : "image/webp" });
    if (upErr) {
      setBusy(null);
      return setError("Gagal mengunggah. Periksa koneksi lalu coba lagi.");
    }
    const res = await addTenantDoc({ tenantId, path, docType });
    setBusy(null);
    if (!res.ok) return setError(res.message ?? "Gagal menyimpan dokumen.");
    setNotice(res.message ?? null);
    router.refresh();
  }

  async function confirmDelete() {
    if (!toDelete) return;
    setBusy("Menghapus…");
    const res = await deleteTenantDoc({ mediaId: toDelete.id });
    setBusy(null);
    setToDelete(null);
    if (!res.ok) setError(res.message ?? "Gagal menghapus dokumen.");
    else setNotice(res.message ?? null);
    router.refresh();
  }

  return (
    <Card className="flex flex-col gap-4">
      <SectionTitle subtitle="KTP, perjanjian sewa, foto. Tautan berlaku 5 menit.">Dokumen penghuni</SectionTitle>
      {error && <FormMessage tone="error">{error}</FormMessage>}
      {notice && <FormMessage tone="success">{notice}</FormMessage>}
      <div role="group" aria-label="Jenis dokumen" className="flex flex-wrap gap-2">
        {TENANT_DOC_TYPES.map((t) => (
          <Chip key={t.value} selected={docType === t.value} className="bg-bg" onClick={() => setDocType(t.value)}>
            {t.label}
          </Chip>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <PillButton
          icon={busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Upload className="size-4" aria-hidden />}
          onClick={() => inputRef.current?.click()}
          disabled={!!busy}
        >
          {busy ?? `Unggah ${TENANT_DOC_TYPES.find((t) => t.value === docType)?.label}`}
        </PillButton>
        <span className="text-xs text-muted">Foto (dikecilkan otomatis) atau PDF, maksimal 10 MB.</span>
        <input
          ref={inputRef}
          type="file"
          accept="image/*,application/pdf"
          hidden
          aria-label="Pilih file dokumen"
          onChange={(e) => upload(e.target.files?.[0])}
        />
      </div>

      {docs.length === 0 ? (
        <EmptyState icon={<FileText className="size-6" aria-hidden />} title="Belum ada dokumen" />
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {docs.map((doc) => (
            <li key={doc.id} className="relative flex flex-col overflow-hidden rounded-[18px] bg-bg">
              {doc.url ? (
                <a href={doc.url} target="_blank" rel="noopener noreferrer" className="block aspect-[4/3] bg-line" aria-label={`Buka ${doc.label}`}>
                  {doc.isPdf ? (
                    <span className="flex h-full items-center justify-center">
                      <FileText className="size-10 text-muted" aria-hidden />
                    </span>
                  ) : (
                    // Signed URL of a private file: shown directly, never through the image optimizer cache.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={doc.url} alt={doc.label} className="size-full object-cover" />
                  )}
                </a>
              ) : (
                <span className="flex aspect-[4/3] items-center justify-center text-xs text-danger">Tidak bisa dimuat</span>
              )}
              <div className="flex items-center justify-between gap-2 p-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{doc.label}</p>
                  <p className="text-xs text-muted">
                    {doc.isPdf ? "PDF · " : ""}
                    {formatDate(doc.createdAt)}
                  </p>
                </div>
                {canDelete && (
                  <button
                    type="button"
                    onClick={() => setToDelete(doc)}
                    aria-label={`Hapus ${doc.label}`}
                    className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-surface hover:bg-line"
                  >
                    <Trash2 className="size-4" aria-hidden />
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      <Dialog open={!!toDelete} onClose={() => setToDelete(null)} title="Hapus dokumen?" description={toDelete?.label}>
        <p className="text-sm text-muted">File dihapus permanen dari penyimpanan. Penghapusan tercatat di log aktivitas.</p>
        <div className="mt-4 flex gap-2">
          <PillButton variant="secondary" className="flex-1 bg-bg" onClick={() => setToDelete(null)}>
            Batal
          </PillButton>
          <PillButton className="flex-1" onClick={confirmDelete} disabled={!!busy}>
            {busy ?? "Hapus"}
          </PillButton>
        </div>
      </Dialog>
    </Card>
  );
}
