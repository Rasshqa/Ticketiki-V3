import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { domains } from "@/db/schema";
import { requireSuperAdmin } from "@/lib/rbac";
import { uuidSchema } from "@/lib/validation";
import { recordAuditLog } from "@/lib/audit";
import { getRequestIp } from "@/lib/auth";
import { AppError, handleApiError } from "@/lib/http";

const patchDomainSchema = z.object({
  dnsVerified: z.boolean(),
  sslStatus: z.enum(["PENDING", "ACTIVE", "FAILED"]),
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
    const parsed = patchDomainSchema.parse(await request.json());

    const updated = await db.transaction(async (tx) => {
      const [row] = await tx
        .update(domains)
        .set({
          dnsVerified: parsed.dnsVerified,
          sslStatus: parsed.sslStatus,
        })
        .where(eq(domains.id, id))
        .returning();

      if (!row) throw new AppError("Domain tidak ditemukan.", 404);

      await recordAuditLog(
        {
          organizerId: row.organizerId,
          eventId: row.eventId,
          actorId: admin.id,
          action: "ADMIN_DOMAIN_VERIFIED",
          entityType: "domain",
          entityId: row.id,
          metadata: {
            hostname: row.hostname,
            dnsVerified: row.dnsVerified,
            sslStatus: row.sslStatus,
          },
          ipAddress: ip,
        },
        tx
      );
      return row;
    });

    return NextResponse.json({ domain: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
