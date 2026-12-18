import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { AppShell } from "@/components/layout/AppShell";
import { AuditLogClient } from "@/components/organizer/AuditLogClient";

export const dynamic = "force-dynamic";

export default async function OrganizerAuditPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/auth?next=/organizer/audit");
  if (!user.organizer) redirect("/organizer");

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
      <AuditLogClient />
    </AppShell>
  );
}
