import { NextResponse } from "next/server";
import { z } from "zod";
import {
  mapMidtransStatus,
  verifyMidtransWebhookSignature,
  verifyWebhookSignature,
} from "@/lib/payment";
import {
  cancelAndReleasePendingOrder,
  finalizePaidOrder,
} from "@/lib/seating-lock";
import { AppError, handleApiError } from "@/lib/http";

const midtransWebhookSchema = z.object({
  order_id: z.string().uuid(),
  status_code: z.string().min(1),
  gross_amount: z.string().min(1),
  signature_key: z.string().min(32),
  transaction_status: z.string().min(1),
  fraud_status: z.string().optional().nullable(),
  transaction_id: z.string().optional(),
  payment_type: z.string().optional(),
});

const sandboxWebhookSchema = z.object({
  orderId: z.string().uuid(),
  paymentRef: z.string().min(3),
  status: z.enum(["PAID", "FAILED", "EXPIRED", "CANCELLED"]),
});

export async function POST(request: Request) {
  try {
    const rawBody = await request.text();
    let bodyObj: Record<string, unknown>;
    try {
      bodyObj = JSON.parse(rawBody) as Record<string, unknown>;
    } catch {
      throw new AppError("Payload webhook bukan JSON yang valid.", 400);
    }

    // 1. Official Midtrans Payment Notification Webhook (SHA-512 signature_key)
    if (typeof bodyObj.signature_key === "string" && bodyObj.order_id) {
      const parsed = midtransWebhookSchema.parse(bodyObj);

      if (!verifyMidtransWebhookSignature(parsed)) {
        throw new AppError(
          "Signature SHA-512 webhook Midtrans tidak valid.",
          401,
          "INVALID_SIGNATURE"
        );
      }

      const mapped = mapMidtransStatus(
        parsed.transaction_status,
        parsed.fraud_status
      );

      if (mapped === "PAID") {
        const ref = parsed.transaction_id || parsed.order_id;
        const result = await finalizePaidOrder(parsed.order_id, ref);
        return NextResponse.json({
          ok: true,
          provider: "midtrans",
          status: "PAID",
          ticketCount: result.tickets.length,
          alreadyPaid: result.alreadyPaid,
        });
      }

      if (mapped === "EXPIRED" || mapped === "CANCELLED") {
        await cancelAndReleasePendingOrder(parsed.order_id, mapped);
        return NextResponse.json({
          ok: true,
          provider: "midtrans",
          status: mapped,
        });
      }

      return NextResponse.json({
        ok: true,
        provider: "midtrans",
        status: mapped,
      });
    }

    // 2. Local Sandbox HMAC-SHA256 Webhook
    const signature = request.headers.get("x-ticketiki-signature");
    if (!verifyWebhookSignature(rawBody, signature)) {
      throw new AppError(
        "Signature webhook pembayaran tidak valid.",
        401,
        "INVALID_SIGNATURE"
      );
    }

    const parsed = sandboxWebhookSchema.parse(bodyObj);

    if (parsed.status === "PAID") {
      const result = await finalizePaidOrder(parsed.orderId, parsed.paymentRef);
      return NextResponse.json({
        ok: true,
        provider: "sandbox",
        status: "PAID",
        ticketCount: result.tickets.length,
        alreadyPaid: result.alreadyPaid,
      });
    }

    await cancelAndReleasePendingOrder(parsed.orderId, parsed.status);
    return NextResponse.json({
      ok: true,
      provider: "sandbox",
      status: parsed.status,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
