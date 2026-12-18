import { NextResponse } from "next/server";
import { checkoutSchema } from "@/lib/validation";
import { requireUser } from "@/lib/rbac";
import { createLockedOrder } from "@/lib/seating-lock";
import { getRequestIp } from "@/lib/auth";
import { handleApiError, AppError } from "@/lib/http";
import { checkRateLimit } from "@/lib/rate-limit";

export async function POST(request: Request) {
  try {
    const user = await requireUser();
    const ip = await getRequestIp();

    const rl = checkRateLimit(`checkout:${user.id}`, 30, 60_000);
    if (!rl.allowed) {
      throw new AppError(
        "Terlalu banyak permintaan checkout. Mohon tunggu sebentar.",
        429,
        "RATE_LIMITED"
      );
    }

    const body = await request.json();
    const parsed = checkoutSchema.parse(body);

    const result = await createLockedOrder({
      userId: user.id,
      eventId: parsed.eventId,
      buyerName: parsed.buyerName,
      buyerEmail: parsed.buyerEmail,
      buyerPhone: parsed.buyerPhone || undefined,
      promoCode: parsed.promoCode || undefined,
      waitlistClaimToken: parsed.waitlistClaimToken || undefined,
      items: parsed.items,
      sessionKey: `user:${user.id}`,
      ipAddress: ip,
    });

    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
