import { NextResponse } from "next/server";
import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  seats,
  ticketScans,
  ticketTiers,
  tickets,
  users,
} from "@/db/schema";
import { requireEventPermission } from "@/lib/rbac";
import { scannerVerifySchema } from "@/lib/validation";
import { hashQrPayload, verifyTicketQrPayload } from "@/lib/qr";
import { recordAuditLog } from "@/lib/audit";
import { getRequestIp } from "@/lib/auth";
import { handleApiError } from "@/lib/http";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = scannerVerifySchema.parse(body);

    // 1. Strict RBAC: user must be Organizer Owner OR active Event Staff with SCAN_TICKET on parsed.eventId
    const access = await requireEventPermission(parsed.eventId, "SCAN_TICKET");
    const ip = await getRequestIp();
    const gateName = parsed.gateName || access.assignedGate || "Gate Utama";
    const deviceInfo =
      parsed.deviceInfo || request.headers.get("user-agent") || "Web Scanner";

    // 2. Cryptographic HMAC Verification
    const qrCheck = verifyTicketQrPayload(parsed.qrPayload, parsed.eventId);
    const tokenHash = hashQrPayload(parsed.qrPayload.trim());

    const outcome = await db.transaction(async (tx) => {
      // Lock the ticket row if it exists in DB (prevents two gates checking in the same QR concurrently)
      const ticketRes = await tx.execute<{
        id: string;
        event_id: string;
        tier_id: string;
        seat_id: string | null;
        attendee_name: string;
        attendee_email: string;
        status: string;
        checked_in_at: Date | null;
      }>(sql`
        SELECT id, event_id, tier_id, seat_id, attendee_name, attendee_email, status, checked_in_at
        FROM tickets
        WHERE qr_token_hash = ${tokenHash}
        FOR UPDATE
      `);

      const ticket = ticketRes.rows[0];

      // Ticket not found at all or signature forged
      if (!ticket) {
        await recordAuditLog(
          {
            organizerId: access.event.organizerId,
            eventId: parsed.eventId,
            actorId: access.user.id,
            action: "TICKET_SCAN_INVALID",
            entityType: "event",
            entityId: parsed.eventId,
            metadata: {
              gateName,
              scanType: parsed.scanType,
              reason: "QR_NOT_FOUND_OR_FORGED",
            },
            ipAddress: ip,
          },
          tx
        );

        return {
          httpStatus: 400,
          result: "INVALID" as const,
          message: "Tiket tidak valid atau tanda tangan QR tidak cocok.",
        };
      }

      // Ticket belongs to a DIFFERENT event
      if (ticket.event_id !== parsed.eventId || !qrCheck.valid) {
        await tx.insert(ticketScans).values({
          ticketId: ticket.id,
          eventId: parsed.eventId,
          scannedByStaffId: access.staffId,
          scannedByUserId: access.user.id,
          scanType: parsed.scanType,
          gateName,
          result: "WRONG_EVENT",
          deviceInfo,
        });

        await recordAuditLog(
          {
            organizerId: access.event.organizerId,
            eventId: parsed.eventId,
            actorId: access.user.id,
            action: "TICKET_SCAN_WRONG_EVENT",
            entityType: "ticket",
            entityId: ticket.id,
            metadata: { gateName, ticketEventId: ticket.event_id },
            ipAddress: ip,
          },
          tx
        );

        return {
          httpStatus: 400,
          result: "WRONG_EVENT" as const,
          message: "Tiket ini milik event lain, tidak berlaku di gate ini.",
        };
      }

      // Fetch tier + seat labels for rich scanner feedback
      const [tierRow] = await tx
        .select({ name: ticketTiers.name })
        .from(ticketTiers)
        .where(eq(ticketTiers.id, ticket.tier_id))
        .limit(1);

      const seatRow = ticket.seat_id
        ? (
            await tx
              .select({ seatNumber: seats.seatNumber, zoneName: seats.zoneName })
              .from(seats)
              .where(eq(seats.id, ticket.seat_id))
              .limit(1)
          )[0]
        : null;

      // Refunded / Cancelled ticket
      if (ticket.status === "REFUNDED" || ticket.status === "CANCELLED") {
        await tx.insert(ticketScans).values({
          ticketId: ticket.id,
          eventId: parsed.eventId,
          scannedByStaffId: access.staffId,
          scannedByUserId: access.user.id,
          scanType: parsed.scanType,
          gateName,
          result: "REFUNDED",
          deviceInfo,
        });

        await recordAuditLog(
          {
            organizerId: access.event.organizerId,
            eventId: parsed.eventId,
            actorId: access.user.id,
            action: "TICKET_SCAN_REFUNDED",
            entityType: "ticket",
            entityId: ticket.id,
            metadata: { gateName, ticketStatus: ticket.status },
            ipAddress: ip,
          },
          tx
        );

        return {
          httpStatus: 400,
          result: "REFUNDED" as const,
          message: "Tiket telah di-refund atau dibatalkan dan tidak berlaku lagi.",
          attendeeName: ticket.attendee_name,
          tierName: tierRow?.name ?? "",
          seatLabel: seatRow?.seatNumber ?? null,
        };
      }

      // Handle OUT (Re-entry check-out)
      if (parsed.scanType === "OUT") {
        if (ticket.status !== "CHECKED_IN") {
          return {
            httpStatus: 409,
            result: "INVALID" as const,
            message: "Peserta belum berstatus CHECKED_IN sehingga tidak bisa check-out.",
            attendeeName: ticket.attendee_name,
            tierName: tierRow?.name ?? "",
            seatLabel: seatRow?.seatNumber ?? null,
          };
        }

        await tx
          .update(tickets)
          .set({ status: "CHECKED_OUT" })
          .where(eq(tickets.id, ticket.id));

        await tx.insert(ticketScans).values({
          ticketId: ticket.id,
          eventId: parsed.eventId,
          scannedByStaffId: access.staffId,
          scannedByUserId: access.user.id,
          scanType: "OUT",
          gateName,
          result: "SUCCESS",
          deviceInfo,
        });

        await recordAuditLog(
          {
            organizerId: access.event.organizerId,
            eventId: parsed.eventId,
            actorId: access.user.id,
            action: "TICKET_CHECK_OUT",
            entityType: "ticket",
            entityId: ticket.id,
            metadata: {
              gateName,
              staffId: access.staffId,
              attendeeName: ticket.attendee_name,
            },
            ipAddress: ip,
          },
          tx
        );

        return {
          httpStatus: 200,
          result: "SUCCESS" as const,
          scanType: "OUT" as const,
          message: "Check-out tercatat. Peserta diizinkan masuk kembali (re-entry).",
          attendeeName: ticket.attendee_name,
          tierName: tierRow?.name ?? "",
          seatLabel: seatRow?.seatNumber ?? null,
        };
      }

      // Handle IN: Duplicate check-in detection with previous scanner actor & time
      if (ticket.status === "CHECKED_IN") {
        const prevScans = await tx
          .select({
            scannedAt: ticketScans.scannedAt,
            gateName: ticketScans.gateName,
            staffName: users.name,
          })
          .from(ticketScans)
          .innerJoin(users, eq(ticketScans.scannedByUserId, users.id))
          .where(
            and(
              eq(ticketScans.ticketId, ticket.id),
              eq(ticketScans.result, "SUCCESS"),
              eq(ticketScans.scanType, "IN")
            )
          )
          .orderBy(desc(ticketScans.scannedAt))
          .limit(1);

        const prev = prevScans[0];

        await tx.insert(ticketScans).values({
          ticketId: ticket.id,
          eventId: parsed.eventId,
          scannedByStaffId: access.staffId,
          scannedByUserId: access.user.id,
          scanType: "IN",
          gateName,
          result: "DUPLICATE",
          deviceInfo,
        });

        await recordAuditLog(
          {
            organizerId: access.event.organizerId,
            eventId: parsed.eventId,
            actorId: access.user.id,
            action: "TICKET_SCAN_DUPLICATE",
            entityType: "ticket",
            entityId: ticket.id,
            metadata: {
              gateName,
              previousScanner: prev?.staffName ?? null,
              previousGate: prev?.gateName ?? null,
              previousScannedAt: prev?.scannedAt?.toISOString() ?? null,
            },
            ipAddress: ip,
          },
          tx
        );

        return {
          httpStatus: 409,
          result: "DUPLICATE" as const,
          message: prev
            ? `Tiket sudah digunakan sebelumnya oleh ${prev.staffName} di ${prev.gateName || "Gate"} pada ${prev.scannedAt.toLocaleTimeString("id-ID")}.`
            : "Tiket sudah pernah check-in sebelumnya.",
          attendeeName: ticket.attendee_name,
          tierName: tierRow?.name ?? "",
          seatLabel: seatRow?.seatNumber ?? null,
          previousScan: prev
            ? {
                staffName: prev.staffName,
                gateName: prev.gateName,
                scannedAt: prev.scannedAt.toISOString(),
              }
            : null,
        };
      }

      // VALID or CHECKED_OUT -> Check-in SUCCESS!
      const now = new Date();
      await tx
        .update(tickets)
        .set({ status: "CHECKED_IN", checkedInAt: now })
        .where(eq(tickets.id, ticket.id));

      await tx.insert(ticketScans).values({
        ticketId: ticket.id,
        eventId: parsed.eventId,
        scannedByStaffId: access.staffId,
        scannedByUserId: access.user.id,
        scanType: "IN",
        gateName,
        result: "SUCCESS",
        deviceInfo,
      });

      await recordAuditLog(
        {
          organizerId: access.event.organizerId,
          eventId: parsed.eventId,
          actorId: access.user.id,
          action: "TICKET_CHECK_IN",
          entityType: "ticket",
          entityId: ticket.id,
          metadata: {
            gateName,
            staffId: access.staffId,
            attendeeName: ticket.attendee_name,
            seatLabel: seatRow?.seatNumber ?? null,
          },
          ipAddress: ip,
        },
        tx
      );

      return {
        httpStatus: 200,
        result: "SUCCESS" as const,
        scanType: "IN" as const,
        message: "Check-in berhasil! Silakan masuk.",
        attendeeName: ticket.attendee_name,
        tierName: tierRow?.name ?? "",
        seatLabel: seatRow?.seatNumber ?? null,
        checkedInAt: now.toISOString(),
      };
    });

    return NextResponse.json(outcome, { status: outcome.httpStatus });
  } catch (err) {
    return handleApiError(err);
  }
}
