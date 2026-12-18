import { NextResponse } from "next/server";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  events,
  eventPages,
  organizers,
  seats,
  ticketTiers,
  venueLayouts,
} from "@/db/schema";
import { AppError, handleApiError } from "@/lib/http";

export async function GET(
  _request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const rows = await db
      .select({
        event: events,
        organizer: {
          id: organizers.id,
          name: organizers.name,
          slug: organizers.slug,
          kycStatus: organizers.kycStatus,
          commissionRate: organizers.commissionRate,
        },
      })
      .from(events)
      .innerJoin(organizers, eq(events.organizerId, organizers.id))
      .where(and(eq(events.slug, slug), eq(events.status, "PUBLISHED")))
      .limit(1);

    const row = rows[0];
    if (!row) {
      throw new AppError("Event tidak ditemukan.", 404, "EVENT_NOT_FOUND");
    }

    const [tiers, layoutRows, seatRows, pageRows] = await Promise.all([
      db
        .select()
        .from(ticketTiers)
        .where(eq(ticketTiers.eventId, row.event.id))
        .orderBy(asc(ticketTiers.price)),
      db
        .select()
        .from(venueLayouts)
        .where(eq(venueLayouts.eventId, row.event.id))
        .limit(1),
      db
        .select()
        .from(seats)
        .where(eq(seats.eventId, row.event.id))
        .orderBy(asc(seats.rowLabel), asc(seats.seatNumber)),
      db
        .select()
        .from(eventPages)
        .where(eq(eventPages.eventId, row.event.id))
        .limit(1),
    ]);

    const now = Date.now();
    const normalizedSeats = seatRows.map((s) => ({
      ...s,
      effectiveStatus:
        s.status === "LOCKED" && s.lockedUntil && s.lockedUntil.getTime() < now
          ? "AVAILABLE"
          : s.status,
    }));

    return NextResponse.json({
      event: row.event,
      organizer: row.organizer,
      tiers,
      layout: layoutRows[0] ?? null,
      seats: normalizedSeats,
      page: pageRows[0] ?? null,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
