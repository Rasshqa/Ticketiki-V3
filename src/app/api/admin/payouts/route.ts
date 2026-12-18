import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { payouts } from "@/db/schema";
import { requireSuperAdmin } from "@/lib/rbac";
import { uuidSchema } from "@/lib/validation";
import { recordAuditLog } from "@/lib/audit";
import { getRequestIp } from "@/lib/auth";
import { AppError, handleApiError } from "@/lib/http";

const reviewPayoutSchema = z.object({
  payoutId: uuidSchema,
  status: z.enum(["APPROVED", "DISBURSED", "REJECTED"]),
  disbursementRef: z.string().trim().max(150).optional(),
});

export async function PATCH(request: Request) {
  try {
    const admin = await requireSuperAdmin();
    const ip = await getRequestIp();
    const parsed = reviewPayoutSchema.parse(await request.json());

    const updated = await db.transaction(async (tx) => {
      const [row] = await tx
        .update(payouts)
        .set({
          status: parsed.status,
          disbursementRef:
            parsed.disbursementRef ||
            (parsed.status === "DISBURSED"
              ? `DISB-${Date.now().toString(36).toUpperCase()}`
              : undefined),
          reviewedByUserId: admin.id,
          reviewedAt: new Date(),
        })
        .where(eq(payouts.id, parsed.payoutId))
        .returning();

      if (!row) throw new AppError("Payout tidak ditemukan.", 404);

      await recordAuditLog(
        {
          organizerId: row.organizerId,
          eventId: row.eventId,
          actorId: admin.id,
          action: `PAYOUT_${parsed.status}`,
          entityType: "payout",
          entityId: row.id,
          metadata: {
            netAmount: row.netAmount,
            disbursementRef: row.disbursementRef,
          },
          ipAddress: ip,
        },
        tx
      );
      return row;
    });

    return NextResponse.json({ payout: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
