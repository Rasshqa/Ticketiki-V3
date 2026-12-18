import { notFound, redirect } from "next/navigation";
import { and, asc, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  eventPages,
  events,
  promoCodes,
  seats,
  ticketTiers,
  venueLayouts,
} from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { SUBSCRIPTION_PLANS } from "@/lib/rbac";
import { AppShell } from "@/components/layout/AppShell";
import { EventStudioClient } from "@/components/organizer/EventStudioClient";

export const dynamic = "force-dynamic";

export default async function OrganizerEventDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const [{ id }, user] = await Promise.all([params, getCurrentUser()]);
  if (!user) redirect(`/auth?next=/organizer/events/${id}`);
  if (!user.organizer) redirect("/organizer");

  // Strict multi-tenant isolation: query MUST match both event.id AND active session organizer.id
  const [eventRow] = await db
    .select()
    .from(events)
    .where(and(eq(events.id, id), eq(events.organizerId, user.organizer.id)))
    .limit(1);

  if (!eventRow) notFound();

  const [tierRows, promoRows, pageRows, layoutRows, seatRows] =
    await Promise.all([
      db
        .select()
        .from(ticketTiers)
        .where(eq(ticketTiers.eventId, eventRow.id))
        .orderBy(asc(ticketTiers.price)),
      db
        .select()
        .from(promoCodes)
        .where(eq(promoCodes.eventId, eventRow.id))
        .orderBy(desc(promoCodes.createdAt)),
      db
        .select()
        .from(eventPages)
        .where(eq(eventPages.eventId, eventRow.id))
        .limit(1),
      db
        .select()
        .from(venueLayouts)
        .where(eq(venueLayouts.eventId, eventRow.id))
        .limit(1),
      db
        .select()
        .from(seats)
        .where(eq(seats.eventId, eventRow.id))
        .orderBy(asc(seats.rowLabel), asc(seats.seatNumber)),
    ]);

  const plan = SUBSCRIPTION_PLANS[user.organizer.subscriptionTier];

  return (
    <AppShell
      user={{
        id: user.id,
        name: user.name,
        email: user.email,
        globalRole: user.globalRole,
        organizerName: user.organizer.name,
      }}
    >
      <EventStudioClient
        event={{
          id: eventRow.id,
          title: eventRow.title,
          slug: eventRow.slug,
          status: eventRow.status,
          visibility: eventRow.visibility,
          seatingMode: eventRow.seatingMode,
          seatLockMinutes: eventRow.seatLockMinutes,
          startAt: eventRow.startAt.toISOString(),
          endAt: eventRow.endAt.toISOString(),
          venueName: eventRow.venueName ?? "",
          venueAddress: eventRow.venueAddress ?? "",
          city: eventRow.city ?? "",
          venueLat: eventRow.venueLat ? Number(eventRow.venueLat) : null,
          venueLng: eventRow.venueLng ? Number(eventRow.venueLng) : null,
        }}
        organizer={{
          subscriptionTier: user.organizer.subscriptionTier,
          kycStatus: user.organizer.kycStatus,
          allowAdvancedSeating: plan.allowAdvancedSeating,
        }}
        initialTiers={tierRows.map((t) => ({
          ...t,
          saleStartAt: t.saleStartAt?.toISOString() ?? null,
          saleEndAt: t.saleEndAt?.toISOString() ?? null,
        }))}
        initialPromos={promoRows.map((p) => ({
          ...p,
          validUntil: p.validUntil?.toISOString() ?? null,
        }))}
        initialPage={pageRows[0] ?? null}
        initialLayout={layoutRows[0] ?? null}
        initialSeats={seatRows}
      />
    </AppShell>
  );
}
