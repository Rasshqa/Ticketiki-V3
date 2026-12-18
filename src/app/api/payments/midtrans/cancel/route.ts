import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { orders } from "@/db/schema";
import { requireUser } from "@/lib/rbac";
import { cancelMidtransTransaction } from "@/lib/payment";
import { cancelAndReleasePendingOrder } from "@/lib/seating-lock";
import { AppError, handleApiError } from "@/lib/http";

const bodySchema = z.object({
  orderId: z.string().uuid(),
});

export async function POST(request: Request) {
  try {
    const user = await requireUser();
    const { orderId } = bodySchema.parse(await request.json());

    const [ord] = await db
      .select()
      .from(orders)
      .where(eq(orders.id, orderId))
      .limit(1);

    if (!ord) {
      throw new AppError("Order tidak ditemukan.", 404);
    }
    if (ord.userId !== user.id && user.globalRole !== "SUPER_ADMIN") {
      throw new AppError("Anda tidak berhak membatalkan order ini.", 403);
    }
    if (ord.paymentStatus !== "PENDING") {
      return NextResponse.json({ ok: true, status: ord.paymentStatus });
    }

    if (ord.paymentProvider === "midtrans") {
      await cancelMidtransTransaction(ord.id);
    }

    await cancelAndReleasePendingOrder(ord.id, "CANCELLED");
    return NextResponse.json({ ok: true, status: "CANCELLED" });
  } catch (err) {
    return handleApiError(err);
  }
}
