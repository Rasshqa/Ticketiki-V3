import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  events,
  orderItems,
  orders,
  refundRequests,
  ticketTiers,
  tickets,
} from "@/db/schema";
import { requireUser } from "@/lib/rbac";
import { refundRequestSchema } from "@/lib/validation";
import { AppError, handleApiError } from "@/lib/http";
import { recordAuditLog } from "@/lib/audit";
import { getRequestIp } from "@/lib/auth";

export async function POST(request: Request) {
  try {
    const user = await requireUser();
    const ip = await getRequestIp();
    const parsed = refundRequestSchema.parse(await request.json());

    const rows = await db
      .select({
        ticket: tickets,
        order: orders,
        event: events,
        tier: ticketTiers,
        orderItem: orderItems,
      })
      .from(tickets)
      .innerJoin(orders, eq(tickets.orderId, orders.id))
      .innerJoin(events, eq(tickets.eventId, events.id))
      .innerJoin(ticketTiers, eq(tickets.tierId, ticketTiers.id))
      .leftJoin(orderItems, eq(tickets.orderItemId, orderItems.id))
      .where(eq(tickets.id, parsed.ticketId))
      .limit(1);

    const row = rows[0];
    if (!row) {
      throw new AppError("Tiket tidak ditemukan.", 404);
    }
    if (row.order.userId !== user.id) {
      throw new AppError("Anda hanya dapat mengajukan refund untuk tiket milik sendiri.", 403);
    }
    if (row.ticket.status !== "VALID") {
      throw new AppError(
        `Tiket berstatus ${row.ticket.status} tidak dapat diajukan refund.`,
        400
      );
    }

    const policy = row.event.refundPolicyJson;
    if (!policy?.allowed) {
      throw new AppError(
        "Event ini tidak mengizinkan pengajuan refund sesuai kebijakan Organizer.",
        400,
        "REFUND_NOT_ALLOWED"
      );
    }

    if (policy.deadlineHoursBeforeEvent !== undefined) {
      const hoursLeft =
        (row.event.startAt.getTime() - Date.now()) / (1000 * 60 * 60);
      if (hoursLeft < policy.deadlineHoursBeforeEvent) {
        throw new AppError(
          `Batas waktu pengajuan refund (${policy.deadlineHoursBeforeEvent} jam sebelum event) telah terlewati.`,
          400,
          "REFUND_DEADLINE_PASSED"
        );
      }
    }

    // Prevent duplicate pending request
    const existing = await db
      .select()
      .from(refundRequests)
      .where(
        and(
          eq(refundRequests.ticketId, row.ticket.id),
          eq(refundRequests.status, "PENDING")
        )
      )
      .limit(1);

    if (existing[0]) {
      throw new AppError(
        "Pengajuan refund untuk tiket ini sedang menunggu peninjauan.",
        409
      );
    }

    // Pro-rata net ticket price calculation (platform fee is non-refundable)
    const baseNetPrice = row.orderItem
      ? Number(row.orderItem.netUnitPrice)
      : Number(row.tier.price);
    const pct = policy.maxRefundPercent ?? 100;
    const refundAmount = Math.round((baseNetPrice * pct) / 100);

    const created = await db.transaction(async (tx) => {
      const [reqRow] = await tx
        .insert(refundRequests)
        .values({
          orderId: row.order.id,
          ticketId: row.ticket.id,
          requestedByUserId: user.id,
          reason: parsed.reason,
          amount: refundAmount.toFixed(2),
          status: "PENDING",
        })
        .returning();

      if (reqRow) {
        await recordAuditLog(
          {
            organizerId: row.event.organizerId,
            eventId: row.event.id,
            actorId: user.id,
            action: "REFUND_REQUESTED",
            entityType: "refund_request",
            entityId: reqRow.id,
            metadata: {
              ticketId: row.ticket.id,
              amount: refundAmount,
              reason: parsed.reason,
            },
            ipAddress: ip,
          },
          tx
        );
      }
      return reqRow;
    });

    return NextResponse.json({ refundRequest: created }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
