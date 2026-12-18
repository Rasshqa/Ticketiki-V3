import { NextResponse } from "next/server";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { ticketTiers } from "@/db/schema";
import { requireOwnedEvent } from "@/lib/rbac";
import {
  ticketTierSchema,
  updateTicketTierSchema,
  uuidSchema,
} from "@/lib/validation";
import { recordAuditLog } from "@/lib/audit";
import { getRequestIp } from "@/lib/auth";
import { AppError, handleApiError } from "@/lib/http";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    uuidSchema.parse(id);
    await requireOwnedEvent(id);

    const tiers = await db
      .select()
      .from(ticketTiers)
      .where(eq(ticketTiers.eventId, id))
      .orderBy(asc(ticketTiers.price));

    return NextResponse.json({ tiers });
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
    const { user, organizer, event } = await requireOwnedEvent(id);
    const ip = await getRequestIp();
    const parsed = ticketTierSchema.parse(await request.json());

    const created = await db.transaction(async (tx) => {
      const [tier] = await tx
        .insert(ticketTiers)
        .values({
          eventId: event.id,
          name: parsed.name,
          colorHex: parsed.colorHex,
          price: parsed.price.toFixed(2),
          quota: parsed.quota,
          isSeated: parsed.isSeated,
          saleStartAt: parsed.saleStartAt ? new Date(parsed.saleStartAt) : null,
          saleEndAt: parsed.saleEndAt ? new Date(parsed.saleEndAt) : null,
        })
        .returning();

      if (tier) {
        await recordAuditLog(
          {
            organizerId: organizer.id,
            eventId: event.id,
            actorId: user.id,
            action: "TICKET_TIER_CREATED",
            entityType: "ticket_tier",
            entityId: tier.id,
            metadata: { name: tier.name, price: tier.price, quota: tier.quota },
            ipAddress: ip,
          },
          tx
        );
      }
      return tier;
    });

    return NextResponse.json({ tier: created }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    uuidSchema.parse(id);
    const { user, organizer } = await requireOwnedEvent(id);
    const ip = await getRequestIp();
    const parsed = updateTicketTierSchema.parse(await request.json());

    const [existing] = await db
      .select()
      .from(ticketTiers)
      .where(and(eq(ticketTiers.id, parsed.tierId), eq(ticketTiers.eventId, id)))
      .limit(1);

    if (!existing) {
      throw new AppError("Kategori tiket tidak ditemukan.", 404);
    }

    if (
      parsed.quota !== undefined &&
      parsed.quota < existing.soldCount + existing.lockedCount
    ) {
      throw new AppError(
        `Kuota tidak boleh lebih kecil dari tiket terjual/terkunci (${existing.soldCount + existing.lockedCount}).`,
        400
      );
    }

    const updated = await db.transaction(async (tx) => {
      const [row] = await tx
        .update(ticketTiers)
        .set({
          ...(parsed.name !== undefined && { name: parsed.name }),
          ...(parsed.price !== undefined && { price: parsed.price.toFixed(2) }),
          ...(parsed.quota !== undefined && { quota: parsed.quota }),
          ...(parsed.saleStartAt !== undefined && {
            saleStartAt: parsed.saleStartAt ? new Date(parsed.saleStartAt) : null,
          }),
          ...(parsed.saleEndAt !== undefined && {
            saleEndAt: parsed.saleEndAt ? new Date(parsed.saleEndAt) : null,
          }),
        })
        .where(
          and(eq(ticketTiers.id, parsed.tierId), eq(ticketTiers.eventId, id))
        )
        .returning();

      if (row) {
        await recordAuditLog(
          {
            organizerId: organizer.id,
            eventId: id,
            actorId: user.id,
            action: "TICKET_TIER_UPDATED",
            entityType: "ticket_tier",
            entityId: row.id,
            metadata: {
              name: row.name,
              saleStartAt: row.saleStartAt?.toISOString() ?? null,
              saleEndAt: row.saleEndAt?.toISOString() ?? null,
            },
            ipAddress: ip,
          },
          tx
        );
      }

      return row;
    });

    return NextResponse.json({ tier: updated });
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
    const tierId = uuidSchema.parse(url.searchParams.get("tierId"));

    const [existing] = await db
      .select()
      .from(ticketTiers)
      .where(and(eq(ticketTiers.id, tierId), eq(ticketTiers.eventId, id)))
      .limit(1);

    if (!existing) {
      throw new AppError("Tier tiket tidak ditemukan.", 404);
    }
    if (existing.soldCount > 0 || existing.lockedCount > 0) {
      throw new AppError(
        "Tier yang sudah memiliki transaksi atau kursi terkunci tidak dapat dihapus.",
        409
      );
    }

    await db.transaction(async (tx) => {
      await tx.delete(ticketTiers).where(eq(ticketTiers.id, tierId));
      await recordAuditLog(
        {
          organizerId: organizer.id,
          eventId: id,
          actorId: user.id,
          action: "TICKET_TIER_DELETED",
          entityType: "ticket_tier",
          entityId: tierId,
          metadata: { name: existing.name },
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
