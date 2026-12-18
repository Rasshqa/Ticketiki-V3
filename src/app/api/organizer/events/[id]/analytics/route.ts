import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import {
  orders,
  promoCodes,
  ticketScans,
  ticketTiers,
  tickets,
} from "@/db/schema";
import { requireEventPermission } from "@/lib/rbac";
import { uuidSchema } from "@/lib/validation";
import { handleApiError } from "@/lib/http";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    uuidSchema.parse(id);
    const { event } = await requireEventPermission(id, "VIEW_ANALYTICS");

    const [orderRows, tierRows, ticketRows, scanRows, promoRows] =
      await Promise.all([
        db.select().from(orders).where(eq(orders.eventId, id)),
        db.select().from(ticketTiers).where(eq(ticketTiers.eventId, id)),
        db.select().from(tickets).where(eq(tickets.eventId, id)),
        db.select().from(ticketScans).where(eq(ticketScans.eventId, id)),
        db.select().from(promoCodes).where(eq(promoCodes.eventId, id)),
      ]);

    const paidOrders = orderRows.filter(
      (o) =>
        o.paymentStatus === "PAID" || o.paymentStatus === "PARTIALLY_REFUNDED"
    );

    const grossRevenue = paidOrders.reduce(
      (sum, o) => sum + Number(o.subtotal) - Number(o.discountAmount),
      0
    );
    const totalPlatformFees = paidOrders.reduce(
      (sum, o) => sum + Number(o.platformFee),
      0
    );

    const activeTickets = ticketRows.filter(
      (t) => t.status !== "REFUNDED" && t.status !== "CANCELLED"
    );
    const checkedInTickets = activeTickets.filter(
      (t) => t.status === "CHECKED_IN" || t.status === "CHECKED_OUT"
    );
    const refundedTickets = ticketRows.filter((t) => t.status === "REFUNDED");

    // Check-in breakdown per gate
    const gateCounts = new Map<string, number>();
    const hourlyCounts = new Map<string, number>();

    for (const scan of scanRows) {
      if (scan.result === "SUCCESS" && scan.scanType === "IN") {
        const gate = scan.gateName || "Gate Utama";
        gateCounts.set(gate, (gateCounts.get(gate) ?? 0) + 1);
        const hourKey = new Date(scan.scannedAt).toLocaleTimeString("id-ID", {
          hour: "2-digit",
          minute: "2-digit",
        }).slice(0, 2) + ":00";
        hourlyCounts.set(hourKey, (hourlyCounts.get(hourKey) ?? 0) + 1);
      }
    }

    return NextResponse.json({
      event: { id: event.id, title: event.title, status: event.status },
      summary: {
        grossRevenue,
        totalPlatformFees,
        paidOrdersCount: paidOrders.length,
        totalActiveTickets: activeTickets.length,
        checkedInCount: checkedInTickets.length,
        refundedCount: refundedTickets.length,
        checkInRate:
          activeTickets.length > 0
            ? Math.round((checkedInTickets.length / activeTickets.length) * 100)
            : 0,
      },
      tiers: tierRows.map((t) => ({
        id: t.id,
        name: t.name,
        price: Number(t.price),
        quota: t.quota,
        soldCount: t.soldCount,
        lockedCount: t.lockedCount,
      })),
      promos: promoRows.map((p) => ({
        id: p.id,
        code: p.code,
        discountType: p.discountType,
        discountValue: Number(p.discountValue),
        usedCount: p.usedCount,
        maxUses: p.maxUses,
      })),
      checkInsByGate: [...gateCounts.entries()].map(([gate, count]) => ({
        gate,
        count,
      })),
      checkInsByHour: [...hourlyCounts.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([hour, count]) => ({ hour, count })),
    });
  } catch (err) {
    return handleApiError(err);
  }
}
