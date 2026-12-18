import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { savedEvents } from "@/db/schema";
import { requireUser } from "@/lib/rbac";
import { handleApiError } from "@/lib/http";

const bodySchema = z.object({ eventId: z.string().uuid() });

export async function POST(request: Request) {
  try {
    const user = await requireUser();
    const { eventId } = bodySchema.parse(await request.json());

    const existing = await db
      .select({ id: savedEvents.id })
      .from(savedEvents)
      .where(
        and(eq(savedEvents.userId, user.id), eq(savedEvents.eventId, eventId))
      )
      .limit(1);

    if (existing[0]) {
      await db.delete(savedEvents).where(eq(savedEvents.id, existing[0].id));
      return NextResponse.json({ saved: false });
    }

    await db.insert(savedEvents).values({ userId: user.id, eventId });
    return NextResponse.json({ saved: true });
  } catch (err) {
    return handleApiError(err);
  }
}
