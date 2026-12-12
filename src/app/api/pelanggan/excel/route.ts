import type { NextRequest } from "next/server";
import writeXlsxFile from "write-excel-file/node";
import { getCurrentProfile } from "@/lib/auth/session";
import { contactStatus, formatPhone, isSegment, SEGMENTS } from "@/lib/customer";
import { todayJakarta } from "@/lib/format";
import { ORG_NAME, generatedLabel } from "@/lib/report-export/common";
import { fileResponse } from "@/lib/report-export/route-helpers";
import { createClient } from "@/lib/supabase/server";

// Customer export (Excel), Super Admin only. /api is not guarded by the proxy, so the role is checked
// here; the data is read with the user's own session through customer_list() (role-checked).
// The file contains full phone numbers: personal data, keep it private.

const json = (status: number, message: string) => Response.json({ message }, { status, headers: { "Cache-Control": "no-store" } });

type Cell = { value: string | number | Date | null; type?: StringConstructor | NumberConstructor | DateConstructor; format?: string; fontWeight?: "bold" } | null;
const txt = (v: string | null, bold = false): Cell => ({ value: v ?? "", type: String, ...(bold ? { fontWeight: "bold" as const } : {}) });
const num = (v: number): Cell => ({ value: v, type: Number, format: "#,##0" });
const rp = (v: number): Cell => ({ value: v, type: Number, format: '"Rp "#,##0' });
const day = (iso: string | null): Cell => (iso ? { value: new Date(`${iso.slice(0, 10)}T00:00:00Z`), type: Date, format: "dd/mm/yyyy" } : txt(""));
const jktDate = (ts: string | null) => (ts ? new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date(ts)) : null);

export async function GET(request: NextRequest) {
  const profile = await getCurrentProfile();
  if (!profile) return json(401, "Silakan masuk terlebih dahulu.");
  if (profile.role !== "super_admin") return json(403, "Export pelanggan hanya untuk Super Admin.");

  const sp = request.nextUrl.searchParams;
  const segment = isSegment(sp.get("segmen")) ? (sp.get("segmen") as string) : "semua";
  const days = Number(sp.get("hari"));
  const q = (sp.get("q") ?? "").trim().slice(0, 40);

  try {
    const supabase = await createClient();
    const rows = [];
    for (let offset = 0; offset < 20_000; offset += 200) {
      const { data, error } = await supabase.rpc("customer_list", {
        p_search: q || undefined,
        p_segment: segment,
        p_days: Number.isInteger(days) && days >= 1 && days <= 3650 ? days : undefined,
        p_limit: 200,
        p_offset: offset,
      });
      if (error) throw error;
      rows.push(...(data ?? []));
      if ((data ?? []).length < 200) break;
    }

    const head = ["Nama", "Nomor WhatsApp", "Tanggal lahir", "Persetujuan", "Kunjungan", "Terakhir datang", "Hari sejak datang", "Total belanja", "Layanan favorit", "Tukang cukur terakhir", "Pengingat terakhir"];
    const data = [
      [txt(ORG_NAME, true)],
      [txt("Data pelanggan barbershop", true)],
      [txt(`Segmen: ${SEGMENTS.find((s) => s.value === segment)?.label ?? "Semua"}${q ? ` · Cari: ${q}` : ""}`)],
      [txt(`Dibuat: ${generatedLabel()}`)],
      [txt("Berisi data pribadi pelanggan. Simpan dengan aman dan jangan disebarkan.")],
      [],
      head.map((h) => txt(h, true)),
      ...rows.map((r) => [
        txt(r.name),
        txt(formatPhone(r.phone)),
        day(r.birth_date),
        txt(contactStatus({ marketing_consent: r.marketing_consent, opt_out_at: r.opt_out_at }).label),
        num(r.visit_count),
        day(jktDate(r.last_visit_at)),
        r.days_since_last_visit === null ? txt("") : num(r.days_since_last_visit),
        rp(Number(r.total_spent)),
        txt(r.favorite_service),
        txt(r.last_barber),
        day(jktDate(r.last_reminder_at)),
      ]),
    ];
    const cols = head.length;
    const sheet = data.map((r) => [...r, ...Array(Math.max(0, cols - r.length)).fill(null)]);
    const sheets = [{ sheet: "Pelanggan", data: sheet, columns: [24, 18, 14, 22, 11, 15, 12, 16, 20, 20, 16].map((width) => ({ width })) }];
    const buffer = await writeXlsxFile(sheets as never, { fontFamily: "Calibri", fontSize: 11 }).toBuffer();
    return fileResponse(buffer, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", `pelanggan-alkhaa-${todayJakarta()}.xlsx`);
  } catch {
    return json(500, "Gagal membuat file pelanggan.");
  }
}
