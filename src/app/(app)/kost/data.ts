import "server-only";
import { MEDIA_BUCKET } from "@/lib/storage";
import { createClient } from "@/lib/supabase/server";

export type TenantRow = {
  id: string;
  roomId: string;
  fullName: string;
  phone: string | null;
  startDate: string;
  endDate: string | null;
  deposit: number;
  status: "aktif" | "selesai";
  notes: string | null;
};
export type TenantDoc = { id: string; label: string; isPdf: boolean; url: string | null; createdAt: string };

const DOC_URL_SECONDS = 300;

export function toTenantRow(t: {
  id: string;
  room_id: string;
  full_name: string;
  phone: string | null;
  start_date: string;
  end_date: string | null;
  deposit: number;
  status: "aktif" | "selesai";
  notes: string | null;
}): TenantRow {
  return {
    id: t.id,
    roomId: t.room_id,
    fullName: t.full_name,
    phone: t.phone,
    startDate: t.start_date,
    endDate: t.end_date,
    deposit: Number(t.deposit),
    status: t.status,
    notes: t.notes,
  };
}

/** Tenant documents with short-lived signed URLs (private bucket; RLS limits admin kost to kost/). */
export async function loadTenantDocs(tenantId: string): Promise<TenantDoc[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("media_files")
    .select("id, storage_path, caption, created_at")
    .eq("ref_table", "tenants")
    .eq("ref_id", tenantId)
    .order("created_at", { ascending: false });
  if (error) throw new Error("Gagal memuat dokumen penghuni.");
  const rows = data ?? [];
  const urls: Record<string, string> = {};
  if (rows.length) {
    const { data: signed } = await supabase.storage.from(MEDIA_BUCKET).createSignedUrls(rows.map((r) => r.storage_path), DOC_URL_SECONDS);
    for (const s of signed ?? []) if (s.path && s.signedUrl) urls[s.path] = s.signedUrl;
  }
  return rows.map((r) => ({
    id: r.id,
    label: r.caption ?? "Dokumen",
    isPdf: r.storage_path.endsWith(".pdf"),
    url: urls[r.storage_path] ?? null,
    createdAt: r.created_at,
  }));
}
