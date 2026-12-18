import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { events } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { AppShell } from "@/components/layout/AppShell";
import { DomainsClient } from "@/components/organizer/DomainsClient";

export const dynamic = "force-dynamic";

export default async function OrganizerDomainsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/auth?next=/organizer/domains");
  if (!user.organizer) redirect("/organizer");

  const orgEvents = await db
    .select({ id: events.id, title: events.title })
    .from(events)
    .where(eq(events.organizerId, user.organizer.id));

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
      <DomainsClient orgEvents={orgEvents} />
    </AppShell>
  );
}
