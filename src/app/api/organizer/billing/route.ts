import { NextResponse } from "next/server";
import { and, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  events,
  orders,
  organizers,
  payouts,
  refundRequests,
  subscriptions,
} from "@/db/schema";
import { requireOrganizerContext, SUBSCRIPTION_PLANS } from "@/lib/rbac";
import { payoutBankSchema } from "@/lib/validation";
import { recordAuditLog } from "@/lib/audit";
import { getRequestIp } from "@/lib/auth";
import { AppError, handleApiError } from "@/lib/http";

export async function GET() {
  try {
    const { organizer } = await requireOrganizerContext();

    const [orgRow] = await db
      .select()
      .from(organizers)
      .where(eq(organizers.id, organizer.id))
      .limit(1);

    const [subRows, payoutRows, orgEvents] = await Promise.all([
      db
        .select()
        .from(subscriptions)
        .where(eq(subscriptions.organizerId, organizer.id))
        .orderBy(desc(subscriptions.createdAt)),
      db
        .select()
        .from(payouts)
        .where(eq(payouts.organizerId, organizer.id))
        .orderBy(desc(payouts.createdAt)),
      db
        .select({ id: events.id, title: events.title })
        .from(events)
        .where(eq(events.organizerId, organizer.id)),
    ]);

    const eventIds = orgEvents.map((e) => e.id);
    let grossSales = 0;
    let totalCommission = 0;
    let refundsTotal = 0;

    if (eventIds.length > 0) {
      const paidOrders = await db
        .select()
        .from(orders)
        .where(
          and(
            inArray(orders.eventId, eventIds),
            inArray(orders.paymentStatus, ["PAID", "PARTIALLY_REFUNDED"])
          )
        );
      for (const o of paidOrders) {
        grossSales += Number(o.subtotal) - Number(o.discountAmount);
        totalCommission += Number(o.platformFee);
      }

      const orderIds = paidOrders.map((o) => o.id);
      if (orderIds.length > 0) {
        const processedRefunds = await db
          .select()
          .from(refundRequests)
          .where(
            and(
              inArray(refundRequests.orderId, orderIds),
              eq(refundRequests.status, "PROCESSED")
            )
          );
        refundsTotal = processedRefunds.reduce(
          (sum, r) => sum + Number(r.amount),
          0
        );
      }
    }

    const alreadyRequestedOrPaid = payoutRows
      .filter((p) => p.status !== "REJECTED")
      .reduce((sum, p) => sum + Number(p.netAmount), 0);

    const availableEscrow = Math.max(
      0,
      grossSales - refundsTotal - alreadyRequestedOrPaid
    );

    return NextResponse.json({
      organizer: orgRow,
      plans: Object.values(SUBSCRIPTION_PLANS),
      subscriptions: subRows,
      payouts: payoutRows,
      escrow: {
        grossSales,
        totalCommission,
        refundsTotal,
        alreadyDisbursedOrPending: alreadyRequestedOrPaid,
        availableEscrow,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}

const actionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("CHANGE_PLAN"),
    tier: z.enum(["STARTER", "PRO", "ENTERPRISE"]),
    billingCycle: z.enum(["MONTHLY", "YEARLY"]).default("MONTHLY"),
  }),
  z.object({
    action: z.literal("UPDATE_BANK"),
    bank: payoutBankSchema,
  }),
  z.object({
    action: z.literal("REQUEST_PAYOUT"),
    eventId: z.string().uuid().optional().nullable(),
  }),
]);

export async function POST(request: Request) {
  try {
    const { user, organizer } = await requireOrganizerContext();
    const ip = await getRequestIp();
    const parsed = actionSchema.parse(await request.json());

    if (parsed.action === "UPDATE_BANK") {
      await db
        .update(organizers)
        .set({ payoutBankJson: parsed.bank })
        .where(eq(organizers.id, organizer.id));

      await recordAuditLog({
        organizerId: organizer.id,
        actorId: user.id,
        action: "PAYOUT_BANK_UPDATED",
        entityType: "organizer",
        entityId: organizer.id,
        metadata: { bankName: parsed.bank.bankName },
        ipAddress: ip,
      });

      return NextResponse.json({ ok: true });
    }

    if (parsed.action === "CHANGE_PLAN") {
      const plan = SUBSCRIPTION_PLANS[parsed.tier];
      const price =
        parsed.billingCycle === "YEARLY"
          ? plan.monthlyPriceIdr * 10
          : plan.monthlyPriceIdr;

      const periodDays = parsed.billingCycle === "YEARLY" ? 365 : 30;
      const periodEnd = new Date(
        Date.now() + periodDays * 24 * 60 * 60 * 1000
      );

      await db.transaction(async (tx) => {
        await tx
          .update(organizers)
          .set({
            subscriptionTier: plan.tier,
            commissionRate: plan.commissionRate.toFixed(2),
          })
          .where(eq(organizers.id, organizer.id));

        await tx.insert(subscriptions).values({
          organizerId: organizer.id,
          tier: plan.tier,
          priceIdr: price.toFixed(2),
          billingCycle: parsed.billingCycle,
          status: "ACTIVE",
          currentPeriodEnd: periodEnd,
          paymentRef: `SUB-${plan.tier}-${Date.now().toString(36).toUpperCase()}`,
        });

        await recordAuditLog(
          {
            organizerId: organizer.id,
            actorId: user.id,
            action: "SUBSCRIPTION_CHANGED",
            entityType: "organizer",
            entityId: organizer.id,
            metadata: {
              tier: plan.tier,
              billingCycle: parsed.billingCycle,
              priceIdr: price,
            },
            ipAddress: ip,
          },
          tx
        );
      });

      return NextResponse.json({ ok: true, tier: plan.tier });
    }

    // REQUEST_PAYOUT
    if (organizer.kycStatus !== "APPROVED") {
      throw new AppError(
        "Pencairan dana hanya tersedia untuk Organizer dengan status KYC APPROVED.",
        403,
        "KYC_REQUIRED"
      );
    }

    const [orgRow] = await db
      .select()
      .from(organizers)
      .where(eq(organizers.id, organizer.id))
      .limit(1);

    if (!orgRow?.payoutBankJson) {
      throw new AppError(
        "Lengkapi data rekening bank terlebih dahulu sebelum mengajukan payout.",
        400
      );
    }

    const orgEvents = await db
      .select({ id: events.id })
      .from(events)
      .where(eq(events.organizerId, organizer.id));
    const eventIds = orgEvents.map((e) => e.id);

    const paidOrders =
      eventIds.length > 0
        ? await db
            .select()
            .from(orders)
            .where(
              and(
                inArray(orders.eventId, eventIds),
                inArray(orders.paymentStatus, ["PAID", "PARTIALLY_REFUNDED"])
              )
            )
        : [];

    const grossSales = paidOrders.reduce(
      (s, o) => s + Number(o.subtotal) - Number(o.discountAmount),
      0
    );
    const platformCommission = paidOrders.reduce(
      (s, o) => s + Number(o.platformFee),
      0
    );

    const orderIds = paidOrders.map((o) => o.id);
    const processedRefunds =
      orderIds.length > 0
        ? await db
            .select()
            .from(refundRequests)
            .where(
              and(
                inArray(refundRequests.orderId, orderIds),
                eq(refundRequests.status, "PROCESSED")
              )
            )
        : [];
    const refundsTotal = processedRefunds.reduce(
      (s, r) => s + Number(r.amount),
      0
    );

    const prevPayouts = await db
      .select()
      .from(payouts)
      .where(eq(payouts.organizerId, organizer.id));
    const alreadyClaimed = prevPayouts
      .filter((p) => p.status !== "REJECTED")
      .reduce((s, p) => s + Number(p.netAmount), 0);

    const netAmount = Math.max(0, grossSales - refundsTotal - alreadyClaimed);
    if (netAmount <= 0) {
      throw new AppError(
        "Belum ada saldo escrow bersih yang dapat dicairkan.",
        400
      );
    }

    const createdPayout = await db.transaction(async (tx) => {
      const [p] = await tx
        .insert(payouts)
        .values({
          organizerId: organizer.id,
          eventId: parsed.eventId ?? null,
          grossSales: grossSales.toFixed(2),
          platformCommission: platformCommission.toFixed(2),
          refundsTotal: refundsTotal.toFixed(2),
          netAmount: netAmount.toFixed(2),
          status: "PENDING",
          bankSnapshotJson: orgRow.payoutBankJson,
        })
        .returning();

      if (p) {
        await recordAuditLog(
          {
            organizerId: organizer.id,
            actorId: user.id,
            action: "PAYOUT_REQUESTED",
            entityType: "payout",
            entityId: p.id,
            metadata: { netAmount },
            ipAddress: ip,
          },
          tx
        );
      }
      return p;
    });

    return NextResponse.json({ payout: createdPayout }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
