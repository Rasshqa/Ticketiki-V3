import { redirect } from "next/navigation";
import { desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { events, ticketTiers } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { AppShell } from "@/components/layout/AppShell";
import { OrganizerDashboardClient } from "@/components/organizer/OrganizerDashboardClient";

export const dynamic = "force-dynamic";

export default async function OrganizerHomePage() {
  const user = await getCurrentUser();
  if (!user) redirect("/auth?next=/organizer");

  if (!user.organizer) {
    return (
      <AppShell
        user={{
          id: user.id,
          name: user.name,
          email: user.email,
          globalRole: user.globalRole,
          organizerName: null,
        }}
      >
        <div className="mx-auto max-w-xl rounded-3xl border border-border-subtle bg-surface p-8 text-center">
          <h1 className="text-xl font-bold text-text-primary">
            Akun Anda Belum Terdaftar sebagai Event Organizer
          </h1>
          <p className="mt-2 text-sm text-text-secondary">
            Daftar akun baru dengan opsi Event Organizer atau masuk menggunakan
            akun demo Organizer (organizer-a@ticketiki.com).
          </p>
        </div>
      </AppShell>
    );
  }

  const eventRows = await db
    .select()
    .from(events)
    .where(eq(events.organizerId, user.organizer.id))
    .orderBy(desc(events.createdAt));

  const tierRows =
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

  const tiersByEvent = new Map<string, typeof tierRows>();
  for (const t of tierRows) {
    const arr = tiersByEvent.get(t.eventId) ?? [];
    arr.push(t);
    tiersByEvent.set(t.eventId, arr);
  }

  return (
    <AppShell
      user={{
        id: user.id,
        name: user.name,
        email: user.email,
        globalRole: user.globalRole,
        organizerName: user.organizer.name,
        hasStaffRole: user.staffAssignments.length > 0,
      }}
    >
      <OrganizerDashboardClient
        organizer={user.organizer}
        initialEvents={eventRows.map((ev) => {
          const t = tiersByEvent.get(ev.id) ?? [];
          return {
            id: ev.id,
            title: ev.title,
            slug: ev.slug,
            city: ev.city,
            venueName: ev.venueName,
            startAt: ev.startAt.toISOString(),
            seatingMode: ev.seatingMode,
            visibility: ev.visibility,
            status: ev.status,
            tierCount: t.length,
            totalQuota: t.reduce((s, x) => s + x.quota, 0),
            totalSold: t.reduce((s, x) => s + x.soldCount, 0),
          };
        })}
      />
    </AppShell>
  );
}
