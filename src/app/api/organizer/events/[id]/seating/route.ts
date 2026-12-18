import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { and, asc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { events, seats, ticketTiers, venueLayouts } from "@/db/schema";
import { requireOwnedEvent, SUBSCRIPTION_PLANS } from "@/lib/rbac";
import { saveSeatingSchema, uuidSchema } from "@/lib/validation";
import { recordAuditLog } from "@/lib/audit";
import { getRequestIp } from "@/lib/auth";
import { AppError, handleApiError } from "@/lib/http";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    uuidSchema.parse(id);
    const { organizer, event } = await requireOwnedEvent(id);

    const [layoutRows, tierRows, seatRows] = await Promise.all([
      db
        .select()
        .from(venueLayouts)
        .where(eq(venueLayouts.eventId, id))
        .limit(1),
      db
        .select()
        .from(ticketTiers)
        .where(eq(ticketTiers.eventId, id))
        .orderBy(asc(ticketTiers.price)),
      db
        .select()
        .from(seats)
        .where(eq(seats.eventId, id))
        .orderBy(asc(seats.rowLabel), asc(seats.seatNumber)),
    ]);

    return NextResponse.json({
      event,
      plan: SUBSCRIPTION_PLANS[organizer.subscriptionTier],
      layout: layoutRows[0] ?? null,
      tiers: tierRows,
      seats: seatRows,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    uuidSchema.parse(id);
    const { user, organizer, event } = await requireOwnedEvent(id);
    const ip = await getRequestIp();
    const parsed = saveSeatingSchema.parse(await request.json());

    const plan = SUBSCRIPTION_PLANS[organizer.subscriptionTier];
    if (
      (parsed.seatingMode === "CANVAS" || parsed.seatingMode === "HYBRID") &&
      !plan.allowAdvancedSeating
    ) {
      throw new AppError(
        "Mode 2D Canvas dan Hybrid Seating memerlukan paket Pro atau Enterprise.",
        403,
        "PLAN_UPGRADE_REQUIRED"
      );
    }

    // Verify all referenced tierIds belong to this event
    const eventTiers = await db
      .select({ id: ticketTiers.id })
      .from(ticketTiers)
      .where(eq(ticketTiers.eventId, id));
    const validTierIds = new Set(eventTiers.map((t) => t.id));
    for (const s of parsed.seats) {
      if (!validTierIds.has(s.tierId)) {
        throw new AppError("Kursi merujuk ke tier tiket yang bukan milik event ini.", 400);
      }
    }

    const result = await db.transaction(async (tx) => {
      await tx
        .update(events)
        .set({ seatingMode: parsed.seatingMode })
        .where(eq(events.id, id));

      const existingLayout = await tx
        .select({ id: venueLayouts.id })
        .from(venueLayouts)
        .where(eq(venueLayouts.eventId, id))
        .limit(1);

      if (existingLayout[0]) {
        await tx
          .update(venueLayouts)
          .set({
            canvasWidth: parsed.canvasWidth,
            canvasHeight: parsed.canvasHeight,
            elementsJson: parsed.elements,
            updatedAt: new Date(),
          })
          .where(eq(venueLayouts.eventId, id));
      } else {
        await tx.insert(venueLayouts).values({
          eventId: id,
          canvasWidth: parsed.canvasWidth,
          canvasHeight: parsed.canvasHeight,
          elementsJson: parsed.elements,
        });
      }

      // Preserve SOLD / LOCKED seats safely; replace only AVAILABLE/BLOCKED seats cleanly
      const currentSeats = await tx
        .select()
        .from(seats)
        .where(eq(seats.eventId, id));

      const immutableIds = new Set(
        currentSeats
          .filter((s) => s.status === "SOLD" || s.status === "LOCKED")
          .map((s) => s.id)
      );

      const removableIds = currentSeats
        .filter((s) => !immutableIds.has(s.id))
        .map((s) => s.id);

      if (removableIds.length > 0) {
        await tx
          .delete(seats)
          .where(and(eq(seats.eventId, id), inArray(seats.id, removableIds)));
      }

      const toInsert = parsed.seats
        .filter((s) => !s.id || !immutableIds.has(s.id))
        .map((s) => ({
          eventId: id,
          tierId: s.tierId,
          zoneName: s.zoneName ?? null,
          rowLabel: s.rowLabel ?? null,
          seatNumber: s.seatNumber ?? null,
          posX: s.posX.toFixed(2),
          posY: s.posY.toFixed(2),
          isAccessible: s.isAccessible ?? false,
          status: s.status ?? ("AVAILABLE" as const),
        }));

      if (toInsert.length > 0) {
        await tx.insert(seats).values(toInsert);
      }

      // Sync seated tier quotas to match actual seat count for seated tiers
      const updatedSeats = await tx
        .select()
        .from(seats)
        .where(eq(seats.eventId, id));

      const seatCountByTier = new Map<string, number>();
      for (const s of updatedSeats) {
        if (s.status !== "BLOCKED") {
          seatCountByTier.set(s.tierId, (seatCountByTier.get(s.tierId) ?? 0) + 1);
        }
      }
      for (const [tierId, count] of seatCountByTier.entries()) {
        await tx
          .update(ticketTiers)
          .set({ isSeated: true, quota: count })
          .where(and(eq(ticketTiers.id, tierId), eq(ticketTiers.eventId, id)));
      }

      await recordAuditLog(
        {
          organizerId: organizer.id,
          eventId: id,
          actorId: user.id,
          action: "SEATING_LAYOUT_UPDATED",
          entityType: "venue_layout",
          entityId: event.id,
          metadata: {
            seatingMode: parsed.seatingMode,
            elementCount: parsed.elements.length,
            seatCount: updatedSeats.length,
          },
          ipAddress: ip,
        },
        tx
      );

      return updatedSeats;
    });

    revalidateTag(`event-page-${id}`);
    return NextResponse.json({
      ok: true,
      seatCount: result.length,
      seats: result,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
