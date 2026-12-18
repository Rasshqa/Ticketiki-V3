import { NextResponse } from "next/server";
import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  orders,
  refundRequests,
  seats,
  ticketTiers,
  tickets,
} from "@/db/schema";
import { requireEventPermission } from "@/lib/rbac";
import { refundReviewSchema, uuidSchema } from "@/lib/validation";
import { recordAuditLog } from "@/lib/audit";
import { getRequestIp } from "@/lib/auth";
import { notifyWaitlistForTier } from "@/lib/seating-lock";
import { sendNotification } from "@/lib/notifications";
import { AppError, handleApiError } from "@/lib/http";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    uuidSchema.parse(id);
    await requireEventPermission(id, "MANAGE_REFUNDS");

    const rows = await db
      .select({
        refund: refundRequests,
        ticket: {
          id: tickets.id,
          attendeeName: tickets.attendeeName,
          attendeeEmail: tickets.attendeeEmail,
          status: tickets.status,
          seatId: tickets.seatId,
        },
        tierName: ticketTiers.name,
        seatNumber: seats.seatNumber,
      })
      .from(refundRequests)
      .innerJoin(tickets, eq(refundRequests.ticketId, tickets.id))
      .innerJoin(ticketTiers, eq(tickets.tierId, ticketTiers.id))
      .leftJoin(seats, eq(tickets.seatId, seats.id))
      .where(eq(tickets.eventId, id))
      .orderBy(desc(refundRequests.createdAt));

    return NextResponse.json({ refunds: rows });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    uuidSchema.parse(id);
    const access = await requireEventPermission(id, "MANAGE_REFUNDS");
    const ip = await getRequestIp();

    const body = await request.json();
    const refundId = uuidSchema.parse(body.refundId);
    const parsed = refundReviewSchema.parse(body);

    let releasedTierId: string | null = null;

    const updated = await db.transaction(async (tx) => {
      const [reqRow] = await tx
        .select()
        .from(refundRequests)
        .where(eq(refundRequests.id, refundId))
        .limit(1);

      if (!reqRow) {
        throw new AppError("Permintaan refund tidak ditemukan.", 404);
      }
      if (reqRow.status !== "PENDING") {
        throw new AppError("Permintaan refund ini sudah diproses sebelumnya.", 409);
      }

      const [ticketRow] = await tx
        .select()
        .from(tickets)
        .where(and(eq(tickets.id, reqRow.ticketId), eq(tickets.eventId, id)))
        .limit(1);

      if (!ticketRow) {
        throw new AppError(
          "Tiket pada permintaan refund bukan milik event ini.",
          403
        );
      }

      const now = new Date();
      const newStatus =
        parsed.decision === "APPROVED" ? "PROCESSED" : "REJECTED";

      const [savedReq] = await tx
        .update(refundRequests)
        .set({
          status: newStatus,
          reviewedByStaffId: access.staffId,
          reviewedByUserId: access.user.id,
          reviewNotes: parsed.reviewNotes || null,
          reviewedAt: now,
        })
        .where(eq(refundRequests.id, refundId))
        .returning();

      if (parsed.decision === "APPROVED") {
        // 1. Invalidate QR ticket
        await tx
          .update(tickets)
          .set({ status: "REFUNDED" })
          .where(eq(tickets.id, ticketRow.id));

        // 2. Return seat to AVAILABLE if seated
        if (ticketRow.seatId) {
          await tx
            .update(seats)
            .set({
              status: "AVAILABLE",
              lockedUntil: null,
              lockedBySession: null,
              lockedByOrderId: null,
            })
            .where(eq(seats.id, ticketRow.seatId));
        }

        // 3. Decrement tier sold_count atomically
        await tx.execute(sql`
          UPDATE ticket_tiers
          SET sold_count = GREATEST(0, sold_count - 1)
          WHERE id = ${ticketRow.tierId}::uuid
        `);

        // 4. Update order status -> REFUNDED if all tickets refunded, else PARTIALLY_REFUNDED
        const orderTickets = await tx
          .select({ status: tickets.status })
          .from(tickets)
          .where(eq(tickets.orderId, ticketRow.orderId));

        const allRefunded = orderTickets.every((t) => t.status === "REFUNDED");
        await tx
          .update(orders)
          .set({
            paymentStatus: allRefunded ? "REFUNDED" : "PARTIALLY_REFUNDED",
          })
          .where(eq(orders.id, ticketRow.orderId));

        releasedTierId = ticketRow.tierId;

        await sendNotification(
          {
            channel: "EMAIL",
            recipient: ticketRow.attendeeEmail,
            subject: `Refund Disetujui: ${access.event.title}`,
            body: `Pengajuan refund tiket Anda sebesar Rp ${Number(reqRow.amount).toLocaleString("id-ID")} telah disetujui dan diproses. Kode QR lama tidak lagi berlaku.`,
            eventId: id,
            orderId: ticketRow.orderId,
          },
          tx
        );
      }

      await recordAuditLog(
        {
          organizerId: access.event.organizerId,
          eventId: id,
          actorId: access.user.id,
          action:
            parsed.decision === "APPROVED"
              ? "REFUND_APPROVED"
              : "REFUND_REJECTED",
          entityType: "refund_request",
          entityId: refundId,
          metadata: {
            ticketId: ticketRow.id,
            amount: reqRow.amount,
            staffId: access.staffId,
            reviewNotes: parsed.reviewNotes ?? null,
          },
          ipAddress: ip,
        },
        tx
      );

      return savedReq;
    });

    // Trigger automatic waitlist notification if a ticket/seat returned to stock!
    let waitlistNotified = 0;
    if (releasedTierId) {
      waitlistNotified = await notifyWaitlistForTier(id, releasedTierId, 1);
    }

    return NextResponse.json({ refundRequest: updated, waitlistNotified });
  } catch (err) {
    return handleApiError(err);
  }
}
