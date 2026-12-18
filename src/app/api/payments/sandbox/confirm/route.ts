import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { orders } from "@/db/schema";
import { requireUser } from "@/lib/rbac";
import { finalizePaidOrder, releaseExpiredLocks } from "@/lib/seating-lock";
import { getRequestIp } from "@/lib/auth";
import { AppError, handleApiError } from "@/lib/http";
import { getPaymentProviderName } from "@/lib/payment";

const bodySchema = z.object({
  orderId: z.string().uuid(),
  action: z.enum(["PAY", "CANCEL"]).default("PAY"),
});

export async function POST(request: Request) {
  try {
    if (getPaymentProviderName() !== "sandbox") {
      throw new AppError(
        "Sandbox payment simulator dinonaktifkan pada mode produksi.",
        403
      );
    }

    const user = await requireUser();
    const ip = await getRequestIp();
    const { orderId, action } = bodySchema.parse(await request.json());

    const [ord] = await db
      .select()
      .from(orders)
      .where(eq(orders.id, orderId))
      .limit(1);

    if (!ord) {
      throw new AppError("Order tidak ditemukan.", 404);
    }
    if (ord.userId !== user.id && user.globalRole !== "SUPER_ADMIN") {
      throw new AppError("Anda tidak berhak memproses pembayaran order ini.", 403);
    }

    if (action === "CANCEL") {
      // Mark expiresAt in the past and run atomic releaser
      await db
        .update(orders)
        .set({ expiresAt: new Date(Date.now() - 1000) })
        .where(eq(orders.id, orderId));
      await releaseExpiredLocks();
      return NextResponse.json({ ok: true, status: "EXPIRED" });
    }

    if (ord.expiresAt.getTime() < Date.now()) {
      await releaseExpiredLocks();
      throw new AppError(
        "Waktu penguncian kursi telah habis. Silakan pilih kursi kembali.",
        410,
        "ORDER_EXPIRED"
      );
    }

    const result = await finalizePaidOrder(
      orderId,
      ord.paymentRef || `PAY-SANDBOX-${orderId.slice(0, 8)}`,
      user.id,
      ip
    );

    return NextResponse.json({
      ok: true,
      status: "PAID",
      tickets: result.tickets,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
