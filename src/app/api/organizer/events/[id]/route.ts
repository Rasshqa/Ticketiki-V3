import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { events, ticketTiers } from "@/db/schema";
import { requireOwnedEvent, SUBSCRIPTION_PLANS } from "@/lib/rbac";
import { updateEventSchema, uuidSchema } from "@/lib/validation";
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
    const tiers = await db
      .select()
      .from(ticketTiers)
      .where(eq(ticketTiers.eventId, event.id));

    return NextResponse.json({ organizer, event, tiers });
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
    const { user, organizer, event } = await requireOwnedEvent(id);
    const ip = await getRequestIp();
    const parsed = updateEventSchema.parse(await request.json());

    const plan = SUBSCRIPTION_PLANS[organizer.subscriptionTier];
    if (
      parsed.seatingMode &&
      (parsed.seatingMode === "CANVAS" || parsed.seatingMode === "HYBRID") &&
      !plan.allowAdvancedSeating
    ) {
      throw new AppError(
        "Mode 2D Canvas & Hybrid Seating memerlukan paket Pro atau Enterprise.",
        403,
        "PLAN_UPGRADE_REQUIRED"
      );
    }

    // KYC Gate: Organizer with PENDING KYC cannot publish a PAID event
    if (parsed.status === "PUBLISHED" && organizer.kycStatus !== "APPROVED") {
      const tiers = await db
        .select({ price: ticketTiers.price })
        .from(ticketTiers)
        .where(eq(ticketTiers.eventId, event.id));
      const hasPaidTier = tiers.some((t) => Number(t.price) > 0);
      if (hasPaidTier) {
        throw new AppError(
          "Akun Organizer belum terverifikasi KYC (APPROVED). Event berbayar hanya dapat dipublish setelah KYC disetujui Super Admin.",
          403,
          "KYC_REQUIRED"
        );
      }
    }

    if (parsed.startAt !== undefined || parsed.endAt !== undefined) {
      const nextStart = parsed.startAt ? new Date(parsed.startAt) : event.startAt;
      const nextEnd = parsed.endAt ? new Date(parsed.endAt) : event.endAt;
      if (Number.isNaN(nextStart.getTime()) || Number.isNaN(nextEnd.getTime())) {
        throw new AppError("Format tanggal event tidak valid.", 400);
      }
      if (nextEnd <= nextStart) {
        throw new AppError(
          "Tanggal/jam selesai event harus setelah tanggal/jam mulai.",
          400
        );
      }
    }

    const updated = await db.transaction(async (tx) => {
      const [ev] = await tx
        .update(events)
        .set({
          ...(parsed.title !== undefined && { title: parsed.title }),
          ...(parsed.slug !== undefined && { slug: parsed.slug }),
          ...(parsed.category !== undefined && { category: parsed.category }),
          ...(parsed.description !== undefined && { description: parsed.description }),
          ...(parsed.venueName !== undefined && { venueName: parsed.venueName }),
          ...(parsed.venueAddress !== undefined && {
            venueAddress: parsed.venueAddress || null,
          }),
          ...(parsed.venueLat !== undefined && {
            venueLat:
              parsed.venueLat !== null ? parsed.venueLat.toFixed(7) : null,
          }),
          ...(parsed.venueLng !== undefined && {
            venueLng:
              parsed.venueLng !== null ? parsed.venueLng.toFixed(7) : null,
          }),
          ...(parsed.city !== undefined && { city: parsed.city }),
          ...(parsed.coverImageUrl !== undefined && {
            coverImageUrl: parsed.coverImageUrl || event.coverImageUrl,
          }),
          ...(parsed.eventType !== undefined && { eventType: parsed.eventType }),
          ...(parsed.startAt !== undefined && { startAt: new Date(parsed.startAt) }),
          ...(parsed.endAt !== undefined && { endAt: new Date(parsed.endAt) }),
          ...(parsed.seatingMode !== undefined && { seatingMode: parsed.seatingMode }),
          ...(parsed.visibility !== undefined && { visibility: parsed.visibility }),
          ...(parsed.seatLockMinutes !== undefined && {
            seatLockMinutes: parsed.seatLockMinutes,
          }),
          ...(parsed.refundPolicy !== undefined && {
            refundPolicyJson: parsed.refundPolicy,
          }),
          ...(parsed.status !== undefined && { status: parsed.status }),
        })
        .where(eq(events.id, event.id))
        .returning();

      await recordAuditLog(
        {
          organizerId: organizer.id,
          eventId: event.id,
          actorId: user.id,
          action:
            parsed.status === "PUBLISHED" ? "EVENT_PUBLISHED" : "EVENT_UPDATED",
          entityType: "event",
          entityId: event.id,
          metadata: { changedFields: Object.keys(parsed) },
          ipAddress: ip,
        },
        tx
      );

      return ev;
    });

    revalidateTag(`event-page-${event.id}`);
    return NextResponse.json({ event: updated });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    uuidSchema.parse(id);
    const { user, organizer, event } = await requireOwnedEvent(id);
    const ip = await getRequestIp();

    await db.transaction(async (tx) => {
      await recordAuditLog(
        {
          organizerId: organizer.id,
          eventId: null,
          actorId: user.id,
          action: "EVENT_DELETED",
          entityType: "event",
          entityId: event.id,
          metadata: { title: event.title },
          ipAddress: ip,
        },
        tx
      );
      await tx.delete(events).where(eq(events.id, event.id));
    });

    revalidateTag(`event-page-${event.id}`);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
