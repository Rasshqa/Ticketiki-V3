import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  domains,
  events,
  notificationLogs,
  orders,
  organizers,
  payouts,
  users,
} from "@/db/schema";
import { requireSuperAdmin } from "@/lib/rbac";
import { handleApiError } from "@/lib/http";

export async function GET() {
  try {
    await requireSuperAdmin();

    const [orgRows, domainRows, payoutRows, eventRows, orderRows, notifRows] =
      await Promise.all([
        db
          .select({
            organizer: organizers,
            ownerName: users.name,
            ownerEmail: users.email,
          })
          .from(organizers)
          .innerJoin(users, eq(organizers.ownerId, users.id))
          .orderBy(desc(organizers.createdAt)),
        db
          .select({
            domain: domains,
            organizerName: organizers.name,
            eventTitle: events.title,
          })
          .from(domains)
          .innerJoin(organizers, eq(domains.organizerId, organizers.id))
          .leftJoin(events, eq(domains.eventId, events.id))
          .orderBy(desc(domains.createdAt)),
        db
          .select({
            payout: payouts,
            organizerName: organizers.name,
          })
          .from(payouts)
          .innerJoin(organizers, eq(payouts.organizerId, organizers.id))
          .orderBy(desc(payouts.createdAt)),
        db
          .select({
            id: events.id,
            title: events.title,
            slug: events.slug,
            status: events.status,
            visibility: events.visibility,
            seatingMode: events.seatingMode,
            organizerName: organizers.name,
          })
          .from(events)
          .innerJoin(organizers, eq(events.organizerId, organizers.id))
          .orderBy(desc(events.createdAt))
          .limit(50),
        db.select().from(orders),
        db
          .select()
          .from(notificationLogs)
          .orderBy(desc(notificationLogs.createdAt))
          .limit(40),
      ]);

    const paidOrders = orderRows.filter(
      (o) =>
        o.paymentStatus === "PAID" || o.paymentStatus === "PARTIALLY_REFUNDED"
    );
    const totalGmv = paidOrders.reduce((s, o) => s + Number(o.totalAmount), 0);
    const totalCommission = paidOrders.reduce(
      (s, o) => s + Number(o.platformFee),
      0
    );

    return NextResponse.json({
      stats: {
        organizerCount: orgRows.length,
        pendingKycCount: orgRows.filter(
          (o) => o.organizer.kycStatus === "PENDING"
        ).length,
        eventCount: eventRows.length,
        paidOrderCount: paidOrders.length,
        totalGmv,
        totalCommission,
      },
      organizers: orgRows,
      domains: domainRows,
      payouts: payoutRows,
      events: eventRows,
      notifications: notifRows,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
