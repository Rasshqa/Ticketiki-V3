import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { AppShell } from "@/components/layout/AppShell";
import { BillingClient } from "@/components/organizer/BillingClient";

export const dynamic = "force-dynamic";

export default async function OrganizerBillingPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/auth?next=/organizer/billing");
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
      <BillingClient />
    </AppShell>
  );
}
