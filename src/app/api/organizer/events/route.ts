import { NextResponse } from "next/server";
import { desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  domains,
  eventPages,
  events,
  ticketTiers,
  venueLayouts,
} from "@/db/schema";
import { requireOrganizerContext, SUBSCRIPTION_PLANS } from "@/lib/rbac";
import { createEventSchema } from "@/lib/validation";
import { recordAuditLog } from "@/lib/audit";
import { getRequestIp } from "@/lib/auth";
import { AppError, handleApiError } from "@/lib/http";

export async function GET() {
  try {
    const { organizer } = await requireOrganizerContext();

    const eventRows = await db
      .select()
      .from(events)
      .where(eq(events.organizerId, organizer.id))
      .orderBy(desc(events.createdAt));

    const tiers =
      eventRows.length > 0
        ? await db
            .select()
            .from(ticketTiers)
            .where(
              inArray(
                ticketTiers.eventId,
                eventRows.map((e) => e.id)
              )
            )
        : [];

    const tiersByEvent = new Map<string, typeof tiers>();
    for (const t of tiers) {
      const list = tiersByEvent.get(t.eventId) ?? [];
      list.push(t);
      tiersByEvent.set(t.eventId, list);
    }

    return NextResponse.json({
      organizer,
      events: eventRows.map((ev) => {
        const evTiers = tiersByEvent.get(ev.id) ?? [];
        const totalQuota = evTiers.reduce((s, t) => s + t.quota, 0);
        const totalSold = evTiers.reduce((s, t) => s + t.soldCount, 0);
        return {
          ...ev,
          tierCount: evTiers.length,
          totalQuota,
          totalSold,
        };
      }),
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    const { user, organizer } = await requireOrganizerContext();
    const ip = await getRequestIp();
    const parsed = createEventSchema.parse(await request.json());

    const plan = SUBSCRIPTION_PLANS[organizer.subscriptionTier];
    if (
      (parsed.seatingMode === "CANVAS" || parsed.seatingMode === "HYBRID") &&
      !plan.allowAdvancedSeating
    ) {
      throw new AppError(
        "Mode 2D Canvas & Hybrid Seating memerlukan paket Pro atau Enterprise.",
        403,
        "PLAN_UPGRADE_REQUIRED"
      );
    }

    const startAt = new Date(parsed.startAt);
    const endAt = new Date(parsed.endAt);
    if (Number.isNaN(startAt.getTime()) || Number.isNaN(endAt.getTime())) {
      throw new AppError("Format tanggal event tidak valid.", 400);
    }
    if (endAt <= startAt) {
      throw new AppError("Waktu selesai harus setelah waktu mulai.", 400);
    }

    const created = await db.transaction(async (tx) => {
      const [ev] = await tx
        .insert(events)
        .values({
          organizerId: organizer.id,
          title: parsed.title,
          slug: parsed.slug,
          category: parsed.category,
          description: parsed.description,
          venueName: parsed.venueName,
          venueAddress: parsed.venueAddress || null,
          venueLat:
            parsed.venueLat !== null && parsed.venueLat !== undefined
              ? parsed.venueLat.toFixed(7)
              : null,
          venueLng:
            parsed.venueLng !== null && parsed.venueLng !== undefined
              ? parsed.venueLng.toFixed(7)
              : null,
          city: parsed.city,
          coverImageUrl: parsed.coverImageUrl || "/posters/symphony.svg",
          eventType: parsed.eventType,
          startAt,
          endAt,
          seatingMode: parsed.seatingMode,
          visibility: parsed.visibility,
          seatLockMinutes: parsed.seatLockMinutes,
          refundPolicyJson: parsed.refundPolicy,
          status: "DRAFT",
        })
        .returning();

      if (!ev) throw new AppError("Gagal membuat event.", 500);

      // Initialize default Event Page & Venue Layout & automatic subdomain
      await tx.insert(eventPages).values({
        eventId: ev.id,
        blocksJson: [
          {
            id: "hero-1",
            type: "hero",
            data: {
              headline: ev.title,
              subheadline: ev.description || "",
              ctaLabel: "Pilih Tiket",
            },
          },
          {
            id: "pricing-1",
            type: ev.seatingMode === "NONE" ? "pricing" : "seating_embed",
            data: {
              title:
                ev.seatingMode === "NONE"
                  ? "Kategori Tiket"
                  : "Denah Kursi Interaktif",
            },
          },
        ],
        themeConfigJson: {
          primaryColor: "#6E1D2B",
          accentColor: "#E8B13C",
          canvasColor: "#F4F1EC",
          showPinstripe: true,
        },
        seoMetaJson: {
          title: `${ev.title} | Ticketiki`,
          description: ev.description?.slice(0, 155) || ev.title,
        },
        isPublished: false,
      });

      await tx.insert(venueLayouts).values({
        eventId: ev.id,
        canvasWidth: 1000,
        canvasHeight: 560,
        elementsJson: [
          {
            id: "stage-default",
            type: "stage",
            label: "MAIN STAGE",
            x: 240,
            y: 30,
            width: 520,
            height: 68,
            color: "#6E1D2B",
          },
        ],
      });

      await tx
        .insert(domains)
        .values({
          organizerId: organizer.id,
          eventId: ev.id,
          hostname: `${ev.slug}.localhost`,
          isCustom: false,
          dnsVerified: true,
          sslStatus: "ACTIVE",
        })
        .onConflictDoNothing();

      await recordAuditLog(
        {
          organizerId: organizer.id,
          eventId: ev.id,
          actorId: user.id,
          action: "EVENT_CREATED",
          entityType: "event",
          entityId: ev.id,
          metadata: { title: ev.title, slug: ev.slug, seatingMode: ev.seatingMode },
          ipAddress: ip,
        },
        tx
      );

      return ev;
    });

    return NextResponse.json({ event: created }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
