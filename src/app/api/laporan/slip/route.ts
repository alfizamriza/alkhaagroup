import type { NextRequest } from "next/server";
import { z } from "zod";
import { loadBarberCorrections, loadBarberDaily, loadReport } from "@/lib/report-data";
import { slug } from "@/lib/report-export/common";
import { buildSlipPdf } from "@/lib/report-export/pdf";
import { errorResponse, fileResponse, guardReport } from "@/lib/report-export/route-helpers";

export async function GET(request: NextRequest) {
  const guard = await guardReport(request.nextUrl);
  if ("response" in guard) return guard.response;
  const barberId = z.uuid().safeParse(request.nextUrl.searchParams.get("barber"));
  if (!barberId.success) return Response.json({ message: "Tukang cukur tidak valid." }, { status: 400 });
  const period = { ...guard.period, usaha: "barber" as const };
  try {
    const data = await loadReport(period);
    const barber = data.barbers.find((b) => b.barberId === barberId.data);
    if (!barber) return Response.json({ message: "Tukang cukur tidak ditemukan pada periode ini." }, { status: 404 });
    const [daily, corrections] = await Promise.all([
      loadBarberDaily(barber.barberId, period.from, period.to),
      loadBarberCorrections(barber.barberId, period.from, period.to),
    ]);
    return fileResponse(buildSlipPdf(data, barber, daily, corrections), "application/pdf", `slip-gaji-${slug(barber.name)}-${period.from}_${period.to}.pdf`);
  } catch {
    return errorResponse("Gagal membuat slip gaji.");
  }
}
