import { getCurrentProfile } from "@/lib/auth/session";
import { fetchQrImage, MidtransUnavailableError } from "@/lib/midtrans";
import { createClient } from "@/lib/supabase/server";

// QR image for the kasir panel. The row is read with the caller's session (RLS: kasir sees only
// own orders); the image is fetched server side so the browser never needs Midtrans credentials.

const ORDER_RE = /^TRJ-[0-9]{14}-[A-Z0-9]{6}$/;

export async function GET(_request: Request, ctx: RouteContext<"/api/midtrans/qr/[orderId]">) {
  const profile = await getCurrentProfile();
  if (!profile || (profile.role !== "kasir_barber" && profile.role !== "super_admin")) {
    return new Response(null, { status: 403 });
  }
  const { orderId } = await ctx.params;
  if (!ORDER_RE.test(orderId)) return new Response(null, { status: 404 });

  const supabase = await createClient();
  const { data: row } = await supabase
    .from("midtrans_payments")
    .select("qr_url, status, created_by")
    .eq("order_id", orderId)
    .maybeSingle();
  if (!row || row.created_by !== profile.id || row.status !== "pending" || !row.qr_url) {
    return new Response(null, { status: 404 });
  }

  try {
    const img = await fetchQrImage(row.qr_url);
    return new Response(img.body, {
      headers: { "Content-Type": img.type, "Cache-Control": "private, no-store" },
    });
  } catch (e) {
    if (e instanceof MidtransUnavailableError) return new Response(null, { status: 502 });
    throw e;
  }
}
