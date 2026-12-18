import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { organizers } from "@/db/schema";
import { requireSuperAdmin } from "@/lib/rbac";
import { uuidSchema } from "@/lib/validation";
import { recordAuditLog } from "@/lib/audit";
import { getRequestIp } from "@/lib/auth";
import { AppError, handleApiError } from "@/lib/http";

const patchOrgSchema = z.object({
  kycStatus: z.enum(["PENDING", "APPROVED", "REJECTED", "SUSPENDED"]).optional(),
  kycNotes: z.string().max(500).optional(),
  subscriptionTier: z.enum(["STARTER", "PRO", "ENTERPRISE"]).optional(),
  commissionRate: z.number().min(0).max(50).optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await requireSuperAdmin();
    const ip = await getRequestIp();
    const { id } = await context.params;
    uuidSchema.parse(id);
    const parsed = patchOrgSchema.parse(await request.json());

    const updated = await db.transaction(async (tx) => {
      const [row] = await tx
        .update(organizers)
        .set({
          ...(parsed.kycStatus !== undefined && { kycStatus: parsed.kycStatus }),
          ...(parsed.kycNotes !== undefined && { kycNotes: parsed.kycNotes }),
          ...(parsed.subscriptionTier !== undefined && {
            subscriptionTier: parsed.subscriptionTier,
          }),
          ...(parsed.commissionRate !== undefined && {
            commissionRate: parsed.commissionRate.toFixed(2),
          }),
        })
        .where(eq(organizers.id, id))
        .returning();

      if (!row) throw new AppError("Organizer tidak ditemukan.", 404);

      await recordAuditLog(
        {
          organizerId: row.id,
          actorId: admin.id,
          action: "ADMIN_ORGANIZER_UPDATED",
          entityType: "organizer",
          entityId: row.id,
          metadata: parsed,
          ipAddress: ip,
        },
        tx
      );
      return row;
    });

    return NextResponse.json({ organizer: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
