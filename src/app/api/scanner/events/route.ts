import { NextResponse } from "next/server";
import { and, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { events, eventStaff } from "@/db/schema";
import { requireUser } from "@/lib/rbac";
import { handleApiError } from "@/lib/http";

export async function GET() {
  try {
    const user = await requireUser();

    const assignedStaff = await db
      .select({
        staffId: eventStaff.id,
        eventId: eventStaff.eventId,
        roleName: eventStaff.roleName,
        assignedGate: eventStaff.assignedGate,
        permissionsJson: eventStaff.permissionsJson,
      })
      .from(eventStaff)
      .where(
        and(eq(eventStaff.userId, user.id), eq(eventStaff.isActive, true))
      );

    const scannableStaffEventIds = assignedStaff
      .filter((s) => (s.permissionsJson ?? []).includes("SCAN_TICKET"))
      .map((s) => s.eventId);

    const ownedEvents = user.organizer
      ? await db
          .select()
          .from(events)
          .where(eq(events.organizerId, user.organizer.id))
          .orderBy(desc(events.startAt))
      : [];

    const staffEvents =
      scannableStaffEventIds.length > 0
        ? await db
            .select()
            .from(events)
            .where(inArray(events.id, scannableStaffEventIds))
            .orderBy(desc(events.startAt))
        : [];

    const staffByEvent = new Map(assignedStaff.map((s) => [s.eventId, s]));
    const combinedMap = new Map<
      string,
      {
        id: string;
        title: string;
        venueName: string | null;
        startAt: Date;
        roleName: string;
        assignedGate: string;
      }
    >();

    for (const ev of ownedEvents) {
      combinedMap.set(ev.id, {
        id: ev.id,
        title: ev.title,
        venueName: ev.venueName,
        startAt: ev.startAt,
        roleName: "ORGANIZER_OWNER",
        assignedGate: "Organizer Desk",
      });
    }
    for (const ev of staffEvents) {
      const st = staffByEvent.get(ev.id);
      if (!combinedMap.has(ev.id) && st) {
        combinedMap.set(ev.id, {
          id: ev.id,
          title: ev.title,
          venueName: ev.venueName,
          startAt: ev.startAt,
          roleName: st.roleName,
          assignedGate: st.assignedGate || "Gate Utama",
        });
      }
    }

    return NextResponse.json({ events: [...combinedMap.values()] });
  } catch (err) {
    return handleApiError(err);
  }
}
