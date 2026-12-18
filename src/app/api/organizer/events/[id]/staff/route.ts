import crypto from "crypto";
import { NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { eventStaff, users } from "@/db/schema";
import {
  requireOwnedEvent,
  STAFF_ROLE_PERMISSIONS,
  SUBSCRIPTION_PLANS,
} from "@/lib/rbac";
import { createStaffSchema, uuidSchema } from "@/lib/validation";
import { hashPassword, getRequestIp } from "@/lib/auth";
import { recordAuditLog } from "@/lib/audit";
import { AppError, handleApiError } from "@/lib/http";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    uuidSchema.parse(id);
    const { organizer } = await requireOwnedEvent(id);

    const rows = await db
      .select({
        id: eventStaff.id,
        userId: eventStaff.userId,
        name: users.name,
        email: users.email,
        roleName: eventStaff.roleName,
        permissions: eventStaff.permissionsJson,
        assignedGate: eventStaff.assignedGate,
        isActive: eventStaff.isActive,
        createdAt: eventStaff.createdAt,
      })
      .from(eventStaff)
      .innerJoin(users, eq(eventStaff.userId, users.id))
      .where(eq(eventStaff.eventId, id))
      .orderBy(desc(eventStaff.createdAt));

    const plan = SUBSCRIPTION_PLANS[organizer.subscriptionTier];

    return NextResponse.json({
      staff: rows,
      maxStaff: plan.maxStaffPerEvent,
      subscriptionTier: organizer.subscriptionTier,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    uuidSchema.parse(id);
    const { user, organizer } = await requireOwnedEvent(id);
    const ip = await getRequestIp();
    const parsed = createStaffSchema.parse(await request.json());

    const plan = SUBSCRIPTION_PLANS[organizer.subscriptionTier];
    const currentStaff = await db
      .select({ id: eventStaff.id })
      .from(eventStaff)
      .where(and(eq(eventStaff.eventId, id), eq(eventStaff.isActive, true)));

    if (currentStaff.length >= plan.maxStaffPerEvent) {
      throw new AppError(
        `Paket ${plan.name} membatasi maksimal ${plan.maxStaffPerEvent} staf aktif per event. Upgrade ke Pro untuk hingga 25 staf.`,
        403,
        "STAFF_LIMIT_REACHED"
      );
    }

    const result = await db.transaction(async (tx) => {
      const existingUsers = await tx
        .select()
        .from(users)
        .where(eq(users.email, parsed.email))
        .limit(1);

      let targetUser = existingUsers[0];
      let generatedPassword: string | null = null;

      if (!targetUser) {
        const tempPass =
          parsed.password || `Staff-${crypto.randomBytes(4).toString("hex")}!`;
        generatedPassword = parsed.password ? null : tempPass;
        const passwordHash = await hashPassword(tempPass);
        const [newUser] = await tx
          .insert(users)
          .values({
            name: parsed.name,
            email: parsed.email,
            passwordHash,
            globalRole: "USER",
          })
          .returning();
        if (!newUser) throw new AppError("Gagal membuat akun staf.", 500);
        targetUser = newUser;
      }

      const permissions = STAFF_ROLE_PERMISSIONS[parsed.roleName];

      const [staffRow] = await tx
        .insert(eventStaff)
        .values({
          eventId: id,
          userId: targetUser.id,
          roleName: parsed.roleName,
          permissionsJson: permissions,
          assignedGate: parsed.assignedGate,
          isActive: true,
          createdBy: user.id,
        })
        .returning();

      if (staffRow) {
        await recordAuditLog(
          {
            organizerId: organizer.id,
            eventId: id,
            actorId: user.id,
            action: "STAFF_CREATED",
            entityType: "event_staff",
            entityId: staffRow.id,
            metadata: {
              staffEmail: parsed.email,
              roleName: parsed.roleName,
              assignedGate: parsed.assignedGate,
            },
            ipAddress: ip,
          },
          tx
        );
      }

      return { staff: staffRow, generatedPassword };
    });

    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

const patchStaffSchema = z.object({
  staffId: uuidSchema,
  isActive: z.boolean().optional(),
  roleName: z.enum(["GATE_SCANNER", "BOX_OFFICE", "OPS_MANAGER"]).optional(),
  assignedGate: z.string().trim().min(1).max(100).optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    uuidSchema.parse(id);
    const { user, organizer } = await requireOwnedEvent(id);
    const ip = await getRequestIp();
    const parsed = patchStaffSchema.parse(await request.json());

    const updated = await db.transaction(async (tx) => {
      const [row] = await tx
        .update(eventStaff)
        .set({
          ...(parsed.isActive !== undefined && { isActive: parsed.isActive }),
          ...(parsed.assignedGate !== undefined && {
            assignedGate: parsed.assignedGate,
          }),
          ...(parsed.roleName !== undefined && {
            roleName: parsed.roleName,
            permissionsJson: STAFF_ROLE_PERMISSIONS[parsed.roleName],
          }),
        })
        .where(
          and(eq(eventStaff.id, parsed.staffId), eq(eventStaff.eventId, id))
        )
        .returning();

      if (!row) throw new AppError("Staf panitia tidak ditemukan.", 404);

      await recordAuditLog(
        {
          organizerId: organizer.id,
          eventId: id,
          actorId: user.id,
          action:
            parsed.isActive === false ? "STAFF_REVOKED" : "STAFF_UPDATED",
          entityType: "event_staff",
          entityId: row.id,
          metadata: {
            isActive: row.isActive,
            roleName: row.roleName,
            assignedGate: row.assignedGate,
          },
          ipAddress: ip,
        },
        tx
      );

      return row;
    });

    return NextResponse.json({ staff: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
