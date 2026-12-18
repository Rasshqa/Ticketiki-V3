import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { AppShell } from "@/components/layout/AppShell";
import { ScannerClient } from "@/components/scanner/ScannerClient";

export const dynamic = "force-dynamic";

export default async function ScannerPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/auth?next=/scanner");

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
          <h1 className="text-2xl font-bold text-text-primary">
            Web Scanner Check-in Panitia
          </h1>
          <p className="mt-1 text-sm text-text-secondary">
            Verifikasi QR HMAC secara real-time dengan deteksi duplikat lintas
            gate dan pencatatan audit log otomatis.
          </p>
        </div>
        <ScannerClient />
      </div>
    </AppShell>
  );
}
