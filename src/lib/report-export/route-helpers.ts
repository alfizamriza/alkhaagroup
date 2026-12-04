import "server-only";
import { getCurrentProfile } from "@/lib/auth/session";
import { parsePeriod, type ReportPeriod } from "@/lib/report-period";

// /api is not guarded by the proxy, so every export handler checks the role itself.
// The data is read with the user's own session (RLS + report_* role checks), never the secret key.

const json = (status: number, message: string) =>
  Response.json({ message }, { status, headers: { "Cache-Control": "no-store" } });

export async function guardReport(url: URL): Promise<{ period: ReportPeriod } | { response: Response }> {
  const profile = await getCurrentProfile();
  if (!profile) return { response: json(401, "Silakan masuk terlebih dahulu.") };
  if (profile.role !== "super_admin") return { response: json(403, "Laporan hanya untuk Super Admin.") };
  const period = parsePeriod(Object.fromEntries(url.searchParams));
  if (period.error) return { response: json(400, period.error.replace(" Menampilkan bulan ini.", "")) };
  return { period };
}

export function fileResponse(body: Buffer, contentType: string, filename: string) {
  return new Response(new Uint8Array(body), {
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}

export const errorResponse = (message = "Gagal membuat file laporan.") => json(500, message);
