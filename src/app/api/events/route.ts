import { NextResponse } from "next/server";
import { and, asc, eq, gte, ilike, inArray, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { events, organizers, savedEvents, ticketTiers } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { handleApiError } from "@/lib/http";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const q = url.searchParams.get("q")?.trim() || "";
    const city = url.searchParams.get("city")?.trim() || "";
    const category = url.searchParams.get("category")?.trim() || "";
    const eventType = url.searchParams.get("eventType")?.trim() || "";
    const seatingMode = url.searchParams.get("seatingMode")?.trim() || "";
    const dateFrom = url.searchParams.get("dateFrom")?.trim() || "";
    const maxPriceRaw = url.searchParams.get("maxPrice")?.trim() || "";
    const onlyAvailable = url.searchParams.get("onlyAvailable") === "true";
    const savedOnly = url.searchParams.get("saved") === "true";

    const conditions = [
      eq(events.status, "PUBLISHED"),
      eq(events.visibility, "PUBLIC"),
    ];

    if (q) {
      const pattern = `%${q}%`;
      conditions.push(
        or(
          sql`to_tsvector('indonesian', coalesce(${events.title}, '') || ' ' || coalesce(${events.city}, '') || ' ' || coalesce(${events.venueName}, '') || ' ' || coalesce(${events.category}, '')) @@ plainto_tsquery('indonesian', ${q})`,
          ilike(events.title, pattern),
          ilike(events.venueName, pattern),
          ilike(events.city, pattern),
          ilike(events.description, pattern)
        )!
      );
    }

    if (city) {
      conditions.push(ilike(events.city, `%${city}%`));
    }
    if (category && category !== "ALL") {
      conditions.push(ilike(events.category, `%${category}%`));
    }
    if (
      eventType === "OFFLINE" ||
      eventType === "ONLINE" ||
      eventType === "HYBRID"
    ) {
      conditions.push(eq(events.eventType, eventType));
    }
    if (
      seatingMode === "NONE" ||
      seatingMode === "GRID" ||
      seatingMode === "CANVAS" ||
      seatingMode === "HYBRID"
    ) {
      conditions.push(eq(events.seatingMode, seatingMode));
    } else if (seatingMode === "SEATED") {
      conditions.push(inArray(events.seatingMode, ["GRID", "CANVAS", "HYBRID"]));
    }

    if (dateFrom) {
      const dt = new Date(dateFrom);
      if (!Number.isNaN(dt.getTime())) {
        conditions.push(gte(events.startAt, dt));
      }
    }

    const user = await getCurrentUser();
    let savedEventIdSet = new Set<string>();
    if (user) {
      const savedRows = await db
        .select({ eventId: savedEvents.eventId })
        .from(savedEvents)
        .where(eq(savedEvents.userId, user.id));
      savedEventIdSet = new Set(savedRows.map((r) => r.eventId));
    }

    if (savedOnly) {
      if (!user || savedEventIdSet.size === 0) {
        return NextResponse.json({ events: [] });
      }
      conditions.push(inArray(events.id, [...savedEventIdSet]));
    }

    const eventRows = await db
      .select({
        id: events.id,
        title: events.title,
        slug: events.slug,
        category: events.category,
        description: events.description,
        venueName: events.venueName,
        city: events.city,
        coverImageUrl: events.coverImageUrl,
        eventType: events.eventType,
        startAt: events.startAt,
        endAt: events.endAt,
        seatingMode: events.seatingMode,
        organizerName: organizers.name,
        organizerSlug: organizers.slug,
      })
      .from(events)
      .innerJoin(organizers, eq(events.organizerId, organizers.id))
      .where(and(...conditions))
      .orderBy(asc(events.startAt))
      .limit(60);

    if (eventRows.length === 0) {
      return NextResponse.json({ events: [] });
    }

    const tierRows = await db
      .select()
      .from(ticketTiers)
      .where(
        inArray(
          ticketTiers.eventId,
          eventRows.map((e) => e.id)
        )
      );

    const tiersByEvent = new Map<string, typeof tierRows>();
    for (const t of tierRows) {
      const list = tiersByEvent.get(t.eventId) ?? [];
      list.push(t);
      tiersByEvent.set(t.eventId, list);
    }

    const maxPrice = maxPriceRaw ? Number(maxPriceRaw) : null;

    const enriched = eventRows
      .map((ev) => {
        const tiers = tiersByEvent.get(ev.id) ?? [];
        const prices = tiers.map((t) => Number(t.price));
        const minPrice = prices.length > 0 ? Math.min(...prices) : 0;
        const remainingQuota = tiers.reduce(
          (sum, t) => sum + Math.max(0, t.quota - t.soldCount - t.lockedCount),
          0
        );
        return {
          ...ev,
          minPrice,
          remainingQuota,
          isSaved: savedEventIdSet.has(ev.id),
          tierCount: tiers.length,
        };
      })
      .filter((ev) => {
        if (onlyAvailable && ev.remainingQuota <= 0) return false;
        if (maxPrice !== null && Number.isFinite(maxPrice) && ev.minPrice > maxPrice) {
          return false;
        }
        return true;
      });

    return NextResponse.json({ events: enriched });
  } catch (err) {
    return handleApiError(err);
  }
}
