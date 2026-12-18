import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { events, eventStaff } from "@/db/schema";
import { getCurrentUser, type SessionUser } from "./auth";

export type StaffRoleName = "GATE_SCANNER" | "BOX_OFFICE" | "OPS_MANAGER";

export type StaffPermission =
  | "SCAN_TICKET"
  | "SELL_OTS"
  | "REPRINT_TICKET"
  | "MANAGE_REFUNDS"
  | "MANAGE_WAITLIST"
  | "VIEW_ANALYTICS";

export const STAFF_ROLE_PERMISSIONS: Record<StaffRoleName, StaffPermission[]> = {
  GATE_SCANNER: ["SCAN_TICKET"],
  BOX_OFFICE: ["SCAN_TICKET", "SELL_OTS", "REPRINT_TICKET"],
  OPS_MANAGER: [
    "SCAN_TICKET",
    "SELL_OTS",
    "REPRINT_TICKET",
    "MANAGE_REFUNDS",
    "MANAGE_WAITLIST",
    "VIEW_ANALYTICS",
  ],
};

export interface SubscriptionPlanSpec {
  tier: "STARTER" | "PRO" | "ENTERPRISE";
  name: string;
  monthlyPriceIdr: number;
  commissionRate: number;
  maxStaffPerEvent: number;
  allowCustomDomain: boolean;
  allowAdvancedSeating: boolean; // 2D Canvas & Hybrid
  allowWhatsapp: boolean;
}

export const SUBSCRIPTION_PLANS: Record<
  "STARTER" | "PRO" | "ENTERPRISE",
  SubscriptionPlanSpec
> = {
  STARTER: {
    tier: "STARTER",
    name: "Starter",
    monthlyPriceIdr: 0,
    commissionRate: 5,
    maxStaffPerEvent: 3,
    allowCustomDomain: false,
    allowAdvancedSeating: false,
    allowWhatsapp: false,
  },
  PRO: {
    tier: "PRO",
    name: "Pro",
    monthlyPriceIdr: 299_000,
    commissionRate: 2,
    maxStaffPerEvent: 25,
    allowCustomDomain: true,
    allowAdvancedSeating: true,
    allowWhatsapp: true,
  },
  ENTERPRISE: {
    tier: "ENTERPRISE",
    name: "Enterprise",
    monthlyPriceIdr: 1_499_000,
    commissionRate: 1,
    maxStaffPerEvent: 500,
    allowCustomDomain: true,
    allowAdvancedSeating: true,
    allowWhatsapp: true,
  },
};

export class AuthError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "AuthError";
    this.status = status;
  }
}

export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) {
    throw new AuthError("Autentikasi diperlukan. Silakan masuk terlebih dahulu.", 401);
  }
  return user;
}

export async function requireSuperAdmin(): Promise<SessionUser> {
  const user = await requireUser();
  if (user.globalRole !== "SUPER_ADMIN") {
    throw new AuthError("Akses ditolak. Khusus Super Admin.", 403);
  }
  return user;
}

export async function requireOrganizerContext(): Promise<{
  user: SessionUser;
  organizer: NonNullable<SessionUser["organizer"]>;
}> {
  const user = await requireUser();
  if (!user.organizer) {
    throw new AuthError(
      "Akun Anda belum terdaftar sebagai Organizer.",
      403
    );
  }
  if (user.organizer.kycStatus === "SUSPENDED") {
    throw new AuthError("Akun Organizer Anda sedang ditangguhkan.", 403);
  }
  return { user, organizer: user.organizer };
}

/**
 * Verifies strict multi-tenant ownership of an event by the active organizer session.
 * Never trusts eventId or organizerId from client without DB verification.
 */
export async function requireOwnedEvent(eventId: string) {
  const { user, organizer } = await requireOrganizerContext();

  const rows = await db
    .select()
    .from(events)
    .where(and(eq(events.id, eventId), eq(events.organizerId, organizer.id)))
    .limit(1);

  const event = rows[0];
  if (!event) {
    throw new AuthError(
      "Event tidak ditemukan atau bukan milik tenant Organizer Anda.",
      403
    );
  }

  return { user, organizer, event };
}

/**
 * Checks if the logged-in user is EITHER the event's Organizer owner
 * OR an active Event Staff assigned to this event with the required permission.
 */
export async function requireEventPermission(
  eventId: string,
  permission: StaffPermission
): Promise<{
  user: SessionUser;
  event: typeof events.$inferSelect;
  staffId: string | null;
  assignedGate: string | null;
  isOrganizerOwner: boolean;
}> {
  const user = await requireUser();

  const eventRows = await db
    .select()
    .from(events)
    .where(eq(events.id, eventId))
    .limit(1);

  const event = eventRows[0];
  if (!event) {
    throw new AuthError("Event tidak ditemukan.", 404);
  }

  // Organizer owner has full permissions on their own event
  if (user.organizer && user.organizer.id === event.organizerId) {
    return {
      user,
      event,
      staffId: null,
      assignedGate: "Organizer Desk",
      isOrganizerOwner: true,
    };
  }

  // Otherwise check active scoped Event Staff assignment
  const staffRows = await db
    .select()
    .from(eventStaff)
    .where(
      and(
        eq(eventStaff.eventId, eventId),
        eq(eventStaff.userId, user.id),
        eq(eventStaff.isActive, true)
      )
    )
    .limit(1);

  const staff = staffRows[0];
  if (!staff) {
    throw new AuthError(
      "Anda tidak memiliki penugasan panitia aktif pada event ini.",
      403
    );
  }

  const perms = staff.permissionsJson ?? [];
  if (!perms.includes(permission)) {
    throw new AuthError(
      `Role panitia (${staff.roleName}) tidak memiliki izin ${permission}.`,
      403
    );
  }

  return {
    user,
    event,
    staffId: staff.id,
    assignedGate: staff.assignedGate,
    isOrganizerOwner: false,
  };
}
