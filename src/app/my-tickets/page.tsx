import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { AppShell } from "@/components/layout/AppShell";
import { MyTicketsClient } from "@/components/tickets/MyTicketsClient";

export const dynamic = "force-dynamic";

export default async function MyTicketsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/auth?next=/my-tickets");

  return (
    <AppShell
      user={{
        id: user.id,
        name: user.name,
        email: user.email,
        globalRole: user.globalRole,
        organizerName: user.organizer?.name ?? null,
        hasStaffRole: user.staffAssignments.length > 0,
      }}
    >
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-text-primary">My Tickets</h1>
          <p className="mt-1 text-sm text-text-secondary">
            Daftar E-Ticket QR terenkripsi HMAC Anda beserta status check-in dan
            pengajuan refund.
          </p>
        </div>
        <MyTicketsClient />
      </div>
    </AppShell>
  );
}
