import type { NextRequest } from "next/server";
import { loadReport } from "@/lib/report-data";
import { fileStem } from "@/lib/report-export/common";
import { buildExcel } from "@/lib/report-export/excel";
import { errorResponse, fileResponse, guardReport } from "@/lib/report-export/route-helpers";

export async function GET(request: NextRequest) {
  const guard = await guardReport(request.nextUrl);
  if ("response" in guard) return guard.response;
  try {
    const data = await loadReport(guard.period);
    const xlsx = await buildExcel(data);
    return fileResponse(xlsx, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", `${fileStem(guard.period)}.xlsx`);
  } catch {
    return errorResponse();
  }
}
