import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { ticketTiers, waitlists } from "@/db/schema";
import { requireEventPermission } from "@/lib/rbac";
import { notifyWaitlistForTier } from "@/lib/seating-lock";
import { uuidSchema } from "@/lib/validation";
import { handleApiError } from "@/lib/http";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    uuidSchema.parse(id);
    await requireEventPermission(id, "MANAGE_WAITLIST");

    const rows = await db
      .select({
        waitlist: waitlists,
        tierName: ticketTiers.name,
      })
      .from(waitlists)
      .innerJoin(ticketTiers, eq(waitlists.tierId, ticketTiers.id))
      .where(eq(waitlists.eventId, id))
      .orderBy(desc(waitlists.createdAt));

    return NextResponse.json({ waitlists: rows });
  } catch (err) {
    return handleApiError(err);
  }
}

const triggerSchema = z.object({
  tierId: uuidSchema,
  count: z.number().int().min(1).max(20).default(1),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    uuidSchema.parse(id);
    await requireEventPermission(id, "MANAGE_WAITLIST");
    const parsed = triggerSchema.parse(await request.json());

    const notified = await notifyWaitlistForTier(id, parsed.tierId, parsed.count);
    return NextResponse.json({ ok: true, notified });
  } catch (err) {
    return handleApiError(err);
  }
}
