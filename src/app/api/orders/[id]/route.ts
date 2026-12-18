import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { events, orderItems, orders, seats, ticketTiers, tickets } from "@/db/schema";
import { requireUser } from "@/lib/rbac";
import { AppError, handleApiError } from "@/lib/http";
import { uuidSchema } from "@/lib/validation";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireUser();
    const { id } = await context.params;
    uuidSchema.parse(id);

    const [orderRow] = await db
      .select()
      .from(orders)
      .where(eq(orders.id, id))
      .limit(1);

    if (!orderRow) {
      throw new AppError("Order tidak ditemukan.", 404);
    }

    const [eventRow] = await db
      .select()
      .from(events)
      .where(eq(events.id, orderRow.eventId))
      .limit(1);

    const isOwner = orderRow.userId === user.id;
    const isOrganizerOwner =
      Boolean(user.organizer) &&
      Boolean(eventRow) &&
      user.organizer?.id === eventRow?.organizerId;
    const isAdmin = user.globalRole === "SUPER_ADMIN";

    if (!isOwner && !isOrganizerOwner && !isAdmin) {
      throw new AppError("Anda tidak berhak mengakses pesanan ini.", 403);
    }

    const [items, ticketRows] = await Promise.all([
      db
        .select({
          id: orderItems.id,
          quantity: orderItems.quantity,
          unitPrice: orderItems.unitPrice,
          netUnitPrice: orderItems.netUnitPrice,
          attendeeName: orderItems.attendeeName,
          attendeeEmail: orderItems.attendeeEmail,
          tierName: ticketTiers.name,
          seatNumber: seats.seatNumber,
          zoneName: seats.zoneName,
        })
        .from(orderItems)
        .innerJoin(ticketTiers, eq(orderItems.tierId, ticketTiers.id))
        .leftJoin(seats, eq(orderItems.seatId, seats.id))
        .where(eq(orderItems.orderId, id)),
      db.select().from(tickets).where(eq(tickets.orderId, id)),
    ]);

    return NextResponse.json({
      order: orderRow,
      event: eventRow,
      items,
      tickets: ticketRows,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
