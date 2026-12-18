import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { ticketScans, tickets, users } from "@/db/schema";
import { requireEventPermission } from "@/lib/rbac";
import { uuidSchema } from "@/lib/validation";
import { handleApiError } from "@/lib/http";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const eventId = uuidSchema.parse(url.searchParams.get("eventId"));
    await requireEventPermission(eventId, "SCAN_TICKET");

    const rows = await db
      .select({
        id: ticketScans.id,
        scanType: ticketScans.scanType,
        gateName: ticketScans.gateName,
        result: ticketScans.result,
        scannedAt: ticketScans.scannedAt,
        attendeeName: tickets.attendeeName,
        staffName: users.name,
      })
      .from(ticketScans)
      .innerJoin(tickets, eq(ticketScans.ticketId, tickets.id))
      .innerJoin(users, eq(ticketScans.scannedByUserId, users.id))
      .where(eq(ticketScans.eventId, eventId))
      .orderBy(desc(ticketScans.scannedAt))
      .limit(50);

    return NextResponse.json({ scans: rows });
  } catch (err) {
    return handleApiError(err);
  }
}
