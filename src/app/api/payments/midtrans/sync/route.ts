import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { orders } from "@/db/schema";
import { requireUser } from "@/lib/rbac";
import { fetchMidtransStatus } from "@/lib/payment";
import {
  cancelAndReleasePendingOrder,
  finalizePaidOrder,
} from "@/lib/seating-lock";
import { getRequestIp } from "@/lib/auth";
import { AppError, handleApiError } from "@/lib/http";

const bodySchema = z.object({
  orderId: z.string().uuid(),
});

/**
 * Authoritatively syncs an order's payment status with Midtrans Core API (`GET /v2/{orderId}/status`).
 * Enables immediate E-Ticket issuance after Snap checkout even on localhost without an inbound webhook tunnel.
 */
export async function POST(request: Request) {
  try {
    const user = await requireUser();
    const ip = await getRequestIp();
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
      throw new AppError("Anda tidak berhak menyinkronkan order ini.", 403);
    }
    if (ord.paymentStatus === "PAID") {
      return NextResponse.json({ ok: true, status: "PAID", synced: false });
    }
    if (ord.paymentProvider !== "midtrans") {
      return NextResponse.json({
        ok: true,
        status: ord.paymentStatus,
        synced: false,
      });
    }

    const midtransStatus = await fetchMidtransStatus(ord.id);

    if (midtransStatus.mappedStatus === "PAID") {
      const result = await finalizePaidOrder(
        ord.id,
        midtransStatus.transactionId || ord.paymentRef || ord.id,
        user.id,
        ip
      );
      return NextResponse.json({
        ok: true,
        status: "PAID",
        transactionStatus: midtransStatus.transactionStatus,
        paymentType: midtransStatus.paymentType,
        ticketCount: result.tickets.length,
        synced: true,
      });
    }

    if (
      midtransStatus.mappedStatus === "EXPIRED" ||
      midtransStatus.mappedStatus === "CANCELLED"
    ) {
      await cancelAndReleasePendingOrder(ord.id, midtransStatus.mappedStatus);
      return NextResponse.json({
        ok: true,
        status: midtransStatus.mappedStatus,
        transactionStatus: midtransStatus.transactionStatus,
        synced: true,
      });
    }

    return NextResponse.json({
      ok: true,
      status: "PENDING",
      transactionStatus: midtransStatus.transactionStatus,
      paymentType: midtransStatus.paymentType,
      synced: true,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
