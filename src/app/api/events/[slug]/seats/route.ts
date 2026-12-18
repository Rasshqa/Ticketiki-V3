import { NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { events, seats, ticketTiers } from "@/db/schema";
import { AppError, handleApiError } from "@/lib/http";

export async function GET(
  _request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const [eventRow] = await db
      .select({ id: events.id })
      .from(events)
      .where(eq(events.slug, slug))
      .limit(1);

    if (!eventRow) {
      throw new AppError("Event tidak ditemukan.", 404);
    }

    const [tierRows, seatRows] = await Promise.all([
      db
        .select({
          id: ticketTiers.id,
          quota: ticketTiers.quota,
          soldCount: ticketTiers.soldCount,
          lockedCount: ticketTiers.lockedCount,
          isSeated: ticketTiers.isSeated,
        })
        .from(ticketTiers)
        .where(eq(ticketTiers.eventId, eventRow.id)),
      db
        .select({
          id: seats.id,
          tierId: seats.tierId,
          status: seats.status,
          lockedUntil: seats.lockedUntil,
        })
        .from(seats)
        .where(eq(seats.eventId, eventRow.id))
        .orderBy(asc(seats.rowLabel), asc(seats.seatNumber)),
    ]);

    const now = Date.now();
    return NextResponse.json({
      serverTime: new Date().toISOString(),
      tiers: tierRows.map((t) => ({
        ...t,
        remaining: Math.max(0, t.quota - t.soldCount - t.lockedCount),
      })),
      seats: seatRows.map((s) => ({
        id: s.id,
        tierId: s.tierId,
        status:
          s.status === "LOCKED" && s.lockedUntil && s.lockedUntil.getTime() < now
            ? "AVAILABLE"
            : s.status,
        lockedUntil: s.lockedUntil,
      })),
    });
  } catch (err) {
    return handleApiError(err);
  }
}
