import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { orders, seats, ticketTiers, tickets } from "@/db/schema";
import { requireEventPermission } from "@/lib/rbac";
import { uuidSchema } from "@/lib/validation";
import { escapeCsvCell } from "@/lib/format";
import { handleApiError } from "@/lib/http";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    uuidSchema.parse(id);
    const { event } = await requireEventPermission(id, "VIEW_ANALYTICS");

    const rows = await db
      .select({
        ticketId: tickets.id,
        attendeeName: tickets.attendeeName,
        attendeeEmail: tickets.attendeeEmail,
        ticketStatus: tickets.status,
        checkedInAt: tickets.checkedInAt,
        tierName: ticketTiers.name,
        tierPrice: ticketTiers.price,
        seatNumber: seats.seatNumber,
        zoneName: seats.zoneName,
        orderId: orders.id,
        paymentStatus: orders.paymentStatus,
        paymentRef: orders.paymentRef,
        paidAt: orders.paidAt,
      })
      .from(tickets)
      .innerJoin(orders, eq(tickets.orderId, orders.id))
      .innerJoin(ticketTiers, eq(tickets.tierId, ticketTiers.id))
      .leftJoin(seats, eq(tickets.seatId, seats.id))
      .where(eq(tickets.eventId, id))
      .orderBy(desc(tickets.createdAt));

    const header = [
      "Ticket ID",
      "Order ID",
      "Attendee Name",
      "Attendee Email",
      "Tier",
      "Price (IDR)",
      "Zone",
      "Seat",
      "Ticket Status",
      "Payment Status",
      "Payment Ref",
      "Paid At",
      "Checked In At",
    ];

    const lines = [
      header.map(escapeCsvCell).join(","),
      ...rows.map((r) =>
        [
          r.ticketId,
          r.orderId,
          r.attendeeName,
          r.attendeeEmail,
          r.tierName,
          r.tierPrice,
          r.zoneName ?? "",
          r.seatNumber ?? "",
          r.ticketStatus,
          r.paymentStatus,
          r.paymentRef ?? "",
          r.paidAt?.toISOString() ?? "",
          r.checkedInAt?.toISOString() ?? "",
        ]
          .map(escapeCsvCell)
          .join(",")
      ),
    ];

    const csv = lines.join("\n");
    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="ticketiki-${event.slug}-attendees.csv"`,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
