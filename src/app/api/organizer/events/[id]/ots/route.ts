import { NextResponse } from "next/server";
import { z } from "zod";
import { requireEventPermission } from "@/lib/rbac";
import { createLockedOrder, finalizePaidOrder } from "@/lib/seating-lock";
import { recordAuditLog } from "@/lib/audit";
import { getRequestIp } from "@/lib/auth";
import { uuidSchema } from "@/lib/validation";
import { handleApiError } from "@/lib/http";

const otsSchema = z.object({
  tierId: uuidSchema,
  quantity: z.number().int().min(1).max(10).default(1),
  seatIds: z.array(uuidSchema).optional(),
  attendeeName: z.string().trim().min(2).max(150),
  attendeeEmail: z.string().trim().email().toLowerCase(),
  attendeePhone: z.string().trim().max(30).optional(),
});

/**
 * Box Office On-The-Spot (OTS) ticket sale endpoint.
 * Strictly requires SELL_OTS permission (Box Office, Ops Manager, or Organizer owner).
 * Gate Scanner role is explicitly blocked (403).
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    uuidSchema.parse(id);
    const access = await requireEventPermission(id, "SELL_OTS");
    const ip = await getRequestIp();
    const parsed = otsSchema.parse(await request.json());

    const locked = await createLockedOrder({
      userId: access.user.id,
      eventId: id,
      buyerName: parsed.attendeeName,
      buyerEmail: parsed.attendeeEmail,
      buyerPhone: parsed.attendeePhone,
      items: [
        {
          tierId: parsed.tierId,
          quantity: parsed.quantity,
          seatIds: parsed.seatIds,
        },
      ],
      sessionKey: `ots:${access.user.id}:${Date.now()}`,
      ipAddress: ip,
    });

    const paid = await finalizePaidOrder(
      locked.order.id,
      `OTS-CASH-${locked.order.id.slice(0, 8).toUpperCase()}`,
      access.user.id,
      ip
    );

    await recordAuditLog({
      organizerId: access.event.organizerId,
      eventId: id,
      actorId: access.user.id,
      action: "BOX_OFFICE_OTS_SALE",
      entityType: "order",
      entityId: locked.order.id,
      metadata: {
        staffId: access.staffId,
        attendeeName: parsed.attendeeName,
        quantity: parsed.quantity,
      },
      ipAddress: ip,
    });

    return NextResponse.json(
      { order: locked.order, tickets: paid.tickets },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
