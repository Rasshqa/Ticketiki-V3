import { NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { auditLogs, events, users } from "@/db/schema";
import { requireOrganizerContext } from "@/lib/rbac";
import { uuidSchema } from "@/lib/validation";
import { handleApiError } from "@/lib/http";

export async function GET(request: Request) {
  try {
    // Strictly filtered by the active session's organizer.id (never trusts client organizerId)
    const { organizer } = await requireOrganizerContext();
    const url = new URL(request.url);
    const eventIdParam = url.searchParams.get("eventId");
    const actionParam = url.searchParams.get("action")?.trim();

    const conditions = [eq(auditLogs.organizerId, organizer.id)];
    if (eventIdParam) {
      uuidSchema.parse(eventIdParam);
      conditions.push(eq(auditLogs.eventId, eventIdParam));
    }
    if (actionParam && actionParam !== "ALL") {
      conditions.push(eq(auditLogs.action, actionParam));
    }

    const rows = await db
      .select({
        id: auditLogs.id,
        action: auditLogs.action,
        entityType: auditLogs.entityType,
        entityId: auditLogs.entityId,
        metadata: auditLogs.metadataJson,
        ipAddress: auditLogs.ipAddress,
        createdAt: auditLogs.createdAt,
        actorName: users.name,
        actorEmail: users.email,
        eventTitle: events.title,
      })
      .from(auditLogs)
      .innerJoin(users, eq(auditLogs.actorId, users.id))
      .leftJoin(events, eq(auditLogs.eventId, events.id))
      .where(and(...conditions))
      .orderBy(desc(auditLogs.createdAt))
      .limit(150);

    return NextResponse.json({ logs: rows });
  } catch (err) {
    return handleApiError(err);
  }
}
