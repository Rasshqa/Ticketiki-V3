import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import QRCode from "qrcode";
import { db } from "@/db";
import {
  events,
  orders,
  refundRequests,
  seats,
  ticketTiers,
  tickets,
} from "@/db/schema";
import { requireUser } from "@/lib/rbac";
import { handleApiError } from "@/lib/http";

export async function GET() {
  try {
    const user = await requireUser();

    const rows = await db
      .select({
        ticket: tickets,
        event: {
          id: events.id,
          title: events.title,
          slug: events.slug,
          venueName: events.venueName,
          city: events.city,
          startAt: events.startAt,
          endAt: events.endAt,
          refundPolicyJson: events.refundPolicyJson,
        },
        tier: {
          id: ticketTiers.id,
          name: ticketTiers.name,
          price: ticketTiers.price,
          colorHex: ticketTiers.colorHex,
        },
        seat: {
          seatNumber: seats.seatNumber,
          zoneName: seats.zoneName,
          rowLabel: seats.rowLabel,
        },
        order: {
          id: orders.id,
          paymentStatus: orders.paymentStatus,
          totalAmount: orders.totalAmount,
          paidAt: orders.paidAt,
        },
      })
      .from(tickets)
      .innerJoin(orders, eq(tickets.orderId, orders.id))
      .innerJoin(events, eq(tickets.eventId, events.id))
      .innerJoin(ticketTiers, eq(tickets.tierId, ticketTiers.id))
      .leftJoin(seats, eq(tickets.seatId, seats.id))
      .where(eq(orders.userId, user.id))
      .orderBy(desc(tickets.createdAt));

    const userRefunds = await db
      .select()
      .from(refundRequests)
      .where(eq(refundRequests.requestedByUserId, user.id));

    const refundByTicket = new Map(userRefunds.map((r) => [r.ticketId, r]));

    const enriched = await Promise.all(
      rows.map(async (r) => {
        const qrDataUrl = await QRCode.toDataURL(r.ticket.qrPayload, {
          width: 240,
          margin: 1,
          color: { dark: "#231A1C", light: "#FAF8F5" },
        });
        return {
          ...r,
          qrDataUrl,
          refundRequest: refundByTicket.get(r.ticket.id) ?? null,
        };
      })
    );

    return NextResponse.json({ tickets: enriched });
  } catch (err) {
    return handleApiError(err);
  }
}
