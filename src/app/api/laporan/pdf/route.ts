import type { NextRequest } from "next/server";
import { loadReport } from "@/lib/report-data";
import { fileStem } from "@/lib/report-export/common";
import { buildReportPdf } from "@/lib/report-export/pdf";
import { errorResponse, fileResponse, guardReport } from "@/lib/report-export/route-helpers";

export async function GET(request: NextRequest) {
  const guard = await guardReport(request.nextUrl);
  if ("response" in guard) return guard.response;
  try {
    const data = await loadReport(guard.period);
    return fileResponse(buildReportPdf(data), "application/pdf", `${fileStem(guard.period)}.pdf`);
  } catch {
    return errorResponse();
  }
}
