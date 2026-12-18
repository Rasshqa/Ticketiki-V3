import { Suspense } from "react";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { events, organizers, savedEvents, ticketTiers, tickets } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { AppShell } from "@/components/layout/AppShell";
import {
  MarketplaceClient,
  type MarketplaceEvent,
} from "@/components/marketplace/MarketplaceClient";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [user, eventRows, ticketCountRows] = await Promise.all([
    getCurrentUser(),
    db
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
      })
      .from(events)
      .innerJoin(organizers, eq(events.organizerId, organizers.id))
      .where(and(eq(events.status, "PUBLISHED"), eq(events.visibility, "PUBLIC")))
      .orderBy(asc(events.startAt))
      .limit(30),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(tickets)
      .where(eq(tickets.status, "VALID")),
  ]);

  const [tierRows, savedRows] = await Promise.all([
    eventRows.length > 0
      ? db
          .select()
          .from(ticketTiers)
          .where(
            inArray(
              ticketTiers.eventId,
              eventRows.map((e) => e.id)
            )
          )
      : Promise.resolve([]),
    user
      ? db
          .select({ eventId: savedEvents.eventId })
          .from(savedEvents)
          .where(eq(savedEvents.userId, user.id))
      : Promise.resolve([]),
  ]);

  const savedSet = new Set(savedRows.map((s) => s.eventId));
  const tiersByEvent = new Map<string, typeof tierRows>();
  for (const t of tierRows) {
    const arr = tiersByEvent.get(t.eventId) ?? [];
    arr.push(t);
    tiersByEvent.set(t.eventId, arr);
  }

  const initialEvents: MarketplaceEvent[] = eventRows.map((ev) => {
    const tiers = tiersByEvent.get(ev.id) ?? [];
    const prices = tiers.map((t) => Number(t.price));
    return {
      ...ev,
      startAt: ev.startAt.toISOString(),
      endAt: ev.endAt.toISOString(),
      minPrice: prices.length > 0 ? Math.min(...prices) : 0,
      remainingQuota: tiers.reduce(
        (sum, t) => sum + Math.max(0, t.quota - t.soldCount - t.lockedCount),
        0
      ),
      isSaved: savedSet.has(ev.id),
    };
  });

  const realTicketsBookedCount = ticketCountRows[0]?.count ?? 0;

  return (
    <AppShell
      user={
        user
          ? {
              id: user.id,
              name: user.name,
              email: user.email,
              globalRole: user.globalRole,
              organizerName: user.organizer?.name ?? null,
              hasStaffRole: user.staffAssignments.length > 0,
            }
          : null
      }
    >
      <Suspense
        fallback={
          <div className="rounded-3xl bg-surface p-8 text-sm text-text-secondary">
            Memuat direktori event...
          </div>
        }
      >
        <MarketplaceClient
          initialEvents={initialEvents}
          realTicketsBookedCount={realTicketsBookedCount}
          isAuthenticated={Boolean(user)}
        />
      </Suspense>
    </AppShell>
  );
}
