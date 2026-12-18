import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { AppShell } from "@/components/layout/AppShell";
import { SuperAdminClient } from "@/components/admin/SuperAdminClient";

export const dynamic = "force-dynamic";

export default async function SuperAdminPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/auth?next=/admin");
  if (user.globalRole !== "SUPER_ADMIN") redirect("/forbidden");

  return (
    <AppShell
      user={{
        id: user.id,
        name: user.name,
        email: user.email,
        globalRole: user.globalRole,
        organizerName: user.organizer?.name ?? null,
      }}
    >
      <SuperAdminClient />
    </AppShell>
  );
}
