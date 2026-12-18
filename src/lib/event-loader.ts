import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  domains,
  eventPages,
  events,
  organizers,
  seats,
  ticketTiers,
  venueLayouts,
} from "@/db/schema";

export async function loadPublicEventBySlug(slug: string) {
  const rows = await db
    .select({
      event: events,
      organizer: {
        id: organizers.id,
        name: organizers.name,
        slug: organizers.slug,
        commissionRate: organizers.commissionRate,
        kycStatus: organizers.kycStatus,
      },
    })
    .from(events)
    .innerJoin(organizers, eq(events.organizerId, organizers.id))
    .where(eq(events.slug, slug))
    .limit(1);

  const row = rows[0];
  if (!row || row.event.status !== "PUBLISHED") return null;

  return hydrateEventPage(row.event, row.organizer);
}

export async function loadPublicEventByDomain(hostname: string) {
  const cleanHost = hostname.toLowerCase().trim();
  const domainRows = await db
    .select()
    .from(domains)
    .where(eq(domains.hostname, cleanHost))
    .limit(1);

  const dom = domainRows[0];

  // Fallback: match subdomain prefix directly against event.slug if no explicit domain record
  if (!dom) {
    const subSlug = cleanHost.split(".")[0];
    if (subSlug) {
      return loadPublicEventBySlug(subSlug);
    }
    return null;
  }

  if (dom.eventId) {
    const rows = await db
      .select({
        event: events,
        organizer: {
          id: organizers.id,
          name: organizers.name,
          slug: organizers.slug,
          commissionRate: organizers.commissionRate,
          kycStatus: organizers.kycStatus,
        },
      })
      .from(events)
      .innerJoin(organizers, eq(events.organizerId, organizers.id))
      .where(eq(events.id, dom.eventId))
      .limit(1);

    const row = rows[0];
    if (!row || row.event.status !== "PUBLISHED") return null;
    return hydrateEventPage(row.event, row.organizer);
  }

  // Domain attached to organizer without specific event -> load organizer's latest published event
  const rows = await db
    .select({
      event: events,
      organizer: {
        id: organizers.id,
        name: organizers.name,
        slug: organizers.slug,
        commissionRate: organizers.commissionRate,
        kycStatus: organizers.kycStatus,
      },
    })
    .from(events)
    .innerJoin(organizers, eq(events.organizerId, organizers.id))
    .where(eq(events.organizerId, dom.organizerId))
    .limit(1);

  const row = rows[0];
  if (!row || row.event.status !== "PUBLISHED") return null;
  return hydrateEventPage(row.event, row.organizer);
}

async function hydrateEventPage(
  event: typeof events.$inferSelect,
  organizer: {
    id: string;
    name: string;
    slug: string;
    commissionRate: string;
    kycStatus: string;
  }
) {
  const [tiers, layoutRows, seatRows, pageRows] = await Promise.all([
    db
      .select()
      .from(ticketTiers)
      .where(eq(ticketTiers.eventId, event.id))
      .orderBy(asc(ticketTiers.price)),
    db
      .select()
      .from(venueLayouts)
      .where(eq(venueLayouts.eventId, event.id))
      .limit(1),
    db
      .select()
      .from(seats)
      .where(eq(seats.eventId, event.id))
      .orderBy(asc(seats.rowLabel), asc(seats.seatNumber)),
    db
      .select()
      .from(eventPages)
      .where(eq(eventPages.eventId, event.id))
      .limit(1),
  ]);

  const now = Date.now();
  const normalizedSeats = seatRows.map((s) => ({
    ...s,
    status:
      s.status === "LOCKED" && s.lockedUntil && s.lockedUntil.getTime() < now
        ? ("AVAILABLE" as const)
        : s.status,
  }));

  return {
    event: {
      ...event,
      startAt: event.startAt.toISOString(),
      endAt: event.endAt.toISOString(),
      venueLat: event.venueLat ? Number(event.venueLat) : null,
      venueLng: event.venueLng ? Number(event.venueLng) : null,
    },
    organizer,
    tiers: tiers.map((t) => ({
      ...t,
      saleStartAt: t.saleStartAt?.toISOString() ?? null,
      saleEndAt: t.saleEndAt?.toISOString() ?? null,
    })),
    layout: layoutRows[0] ?? null,
    seats: normalizedSeats,
    page: pageRows[0] ?? null,
  };
}
