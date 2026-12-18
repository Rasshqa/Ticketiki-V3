import { NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { promoCodes } from "@/db/schema";
import { requireOwnedEvent } from "@/lib/rbac";
import { promoCodeSchema, uuidSchema } from "@/lib/validation";
import { recordAuditLog } from "@/lib/audit";
import { getRequestIp } from "@/lib/auth";
import { handleApiError } from "@/lib/http";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    uuidSchema.parse(id);
    await requireOwnedEvent(id);

    const promos = await db
      .select()
      .from(promoCodes)
      .where(eq(promoCodes.eventId, id))
      .orderBy(desc(promoCodes.createdAt));

    return NextResponse.json({ promos });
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
    const parsed = promoCodeSchema.parse(await request.json());

    const created = await db.transaction(async (tx) => {
      const [promo] = await tx
        .insert(promoCodes)
        .values({
          eventId: id,
          code: parsed.code,
          discountType: parsed.discountType,
          discountValue: parsed.discountValue.toFixed(2),
          maxUses: parsed.maxUses ?? null,
          maxUsesPerUser: parsed.maxUsesPerUser ?? null,
          applicableTierIdsJson: parsed.applicableTierIds ?? null,
          validUntil: parsed.validUntil ? new Date(parsed.validUntil) : null,
        })
        .returning();

      if (promo) {
        await recordAuditLog(
          {
            organizerId: organizer.id,
            eventId: id,
            actorId: user.id,
            action: "PROMO_CREATED",
            entityType: "promo_code",
            entityId: promo.id,
            metadata: {
              code: promo.code,
              discountType: promo.discountType,
              discountValue: promo.discountValue,
            },
            ipAddress: ip,
          },
          tx
        );
      }
      return promo;
    });

    return NextResponse.json({ promo: created }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    uuidSchema.parse(id);
    const { user, organizer } = await requireOwnedEvent(id);
    const ip = await getRequestIp();

    const url = new URL(request.url);
    const promoId = uuidSchema.parse(url.searchParams.get("promoId"));

    await db.transaction(async (tx) => {
      await tx
        .delete(promoCodes)
        .where(and(eq(promoCodes.id, promoId), eq(promoCodes.eventId, id)));
      await recordAuditLog(
        {
          organizerId: organizer.id,
          eventId: id,
          actorId: user.id,
          action: "PROMO_DELETED",
          entityType: "promo_code",
          entityId: promoId,
          ipAddress: ip,
        },
        tx
      );
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
