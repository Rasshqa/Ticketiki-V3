import crypto from "crypto";
import { and, asc, eq, inArray, lt, sql } from "drizzle-orm";
import { db, type AppDb } from "@/db";
import {
  events,
  organizers,
  seats,
  orders,
  orderItems,
  tickets,
  waitlists,
} from "@/db/schema";
import { AppError } from "./http";
import { signTicketQr, hashQrPayload } from "./qr";
import { createPaymentIntent, type PaymentLineItem } from "./payment";
import { sendNotification } from "./notifications";
import { recordAuditLog } from "./audit";
import { SUBSCRIPTION_PLANS } from "./rbac";

export interface CheckoutItemInput {
  tierId: string;
  quantity: number;
  seatIds?: string[];
  attendees?: Array<{ name: string; email: string }>;
}

export interface CreateOrderInput {
  userId: string;
  eventId: string;
  buyerName: string;
  buyerEmail: string;
  buyerPhone?: string;
  promoCode?: string;
  waitlistClaimToken?: string;
  items: CheckoutItemInput[];
  sessionKey: string;
  ipAddress?: string | null;
}

/**
 * Releases expired seat locks & expired PENDING orders atomically,
 * returning GA locked_count and notifying eligible waitlist entries.
 */
export async function releaseExpiredLocks(): Promise<{
  releasedOrders: number;
  releasedSeats: number;
  notifiedWaitlists: number;
}> {
  const now = new Date();
  const affectedTierEvents = new Map<string, { eventId: string; tierId: string; slots: number }>();

  const result = await db.transaction(async (tx) => {
    // 1. Lock expired PENDING orders so concurrent cron runs don't double-release
    const expiredOrderRes = await tx.execute<{ id: string; event_id: string }>(sql`
      SELECT id, event_id FROM orders
      WHERE payment_status = 'PENDING' AND expires_at < ${now}
      FOR UPDATE SKIP LOCKED
    `);
    const expiredOrderIds = expiredOrderRes.rows.map((r) => r.id);

    let releasedSeatsCount = 0;

    if (expiredOrderIds.length > 0) {
      // Mark orders EXPIRED
      await tx
        .update(orders)
        .set({ paymentStatus: "EXPIRED" })
        .where(inArray(orders.id, expiredOrderIds));

      // Fetch order_items to release GA locked_count & seats
      const items = await tx
        .select()
        .from(orderItems)
        .where(inArray(orderItems.orderId, expiredOrderIds));

      const gaCounts = new Map<string, number>();
      const seatIdsToRelease: string[] = [];

      for (const item of items) {
        if (item.seatId) {
          seatIdsToRelease.push(item.seatId);
        } else {
          gaCounts.set(item.tierId, (gaCounts.get(item.tierId) ?? 0) + item.quantity);
        }
        const orderRow = expiredOrderRes.rows.find((o) => o.id === item.orderId);
        if (orderRow) {
          const key = `${orderRow.event_id}:${item.tierId}`;
          const prev = affectedTierEvents.get(key);
          affectedTierEvents.set(key, {
            eventId: orderRow.event_id,
            tierId: item.tierId,
            slots: (prev?.slots ?? 0) + item.quantity,
          });
        }
      }

      for (const [tierId, qty] of gaCounts.entries()) {
        await tx.execute(sql`
          UPDATE ticket_tiers
          SET locked_count = GREATEST(0, locked_count - ${qty})
          WHERE id = ${tierId}
        `);
      }

      if (seatIdsToRelease.length > 0) {
        const released = await tx
          .update(seats)
          .set({
            status: "AVAILABLE",
            lockedUntil: null,
            lockedBySession: null,
            lockedByOrderId: null,
          })
          .where(
            and(
              inArray(seats.id, seatIdsToRelease),
              eq(seats.status, "LOCKED")
            )
          )
          .returning({ id: seats.id });
        releasedSeatsCount += released.length;
      }
    }

    // 2. Also release any orphaned expired seat locks
    const orphanedRes = await tx.execute<{ id: string; event_id: string; tier_id: string }>(sql`
      UPDATE seats
      SET status = 'AVAILABLE', locked_until = NULL, locked_by_session = NULL, locked_by_order_id = NULL
      WHERE status = 'LOCKED' AND locked_until < ${now}
      RETURNING id, event_id, tier_id
    `);
    releasedSeatsCount += orphanedRes.rows.length;
    for (const row of orphanedRes.rows) {
      const key = `${row.event_id}:${row.tier_id}`;
      const prev = affectedTierEvents.get(key);
      affectedTierEvents.set(key, {
        eventId: row.event_id,
        tierId: row.tier_id,
        slots: (prev?.slots ?? 0) + 1,
      });
    }

    // 3. Expire stale NOTIFIED waitlist claims past 30 minutes
    await tx
      .update(waitlists)
      .set({ status: "EXPIRED" })
      .where(
        and(
          eq(waitlists.status, "NOTIFIED"),
          lt(waitlists.claimExpiresAt, now)
        )
      );

    return {
      releasedOrders: expiredOrderIds.length,
      releasedSeats: releasedSeatsCount,
    };
  });

  // 4. Notify next waitlist entries for each tier that gained availability
  let notifiedWaitlists = 0;
  for (const entry of affectedTierEvents.values()) {
    notifiedWaitlists += await notifyWaitlistForTier(
      entry.eventId,
      entry.tierId,
      entry.slots
    );
  }

  return {
    releasedOrders: result.releasedOrders,
    releasedSeats: result.releasedSeats,
    notifiedWaitlists,
  };
}

/**
 * Triggers automatic 30-minute claim notifications for the next waiting users in a tier.
 */
export async function notifyWaitlistForTier(
  eventId: string,
  tierId: string,
  availableSlots: number,
  executor?: AppDb
): Promise<number> {
  if (availableSlots <= 0) return 0;
  const conn = executor ?? db;

  const [eventRow] = await conn
    .select({
      id: events.id,
      title: events.title,
      slug: events.slug,
      organizerId: events.organizerId,
    })
    .from(events)
    .where(eq(events.id, eventId))
    .limit(1);

  if (!eventRow) return 0;

  const [orgRow] = await conn
    .select({ subscriptionTier: organizers.subscriptionTier })
    .from(organizers)
    .where(eq(organizers.id, eventRow.organizerId))
    .limit(1);

  const waitingRows = await conn
    .select()
    .from(waitlists)
    .where(
      and(
        eq(waitlists.eventId, eventId),
        eq(waitlists.tierId, tierId),
        eq(waitlists.status, "WAITING")
      )
    )
    .orderBy(asc(waitlists.createdAt))
    .limit(availableSlots);

  if (waitingRows.length === 0) return 0;

  const now = new Date();
  const expiresAt = new Date(now.getTime() + 30 * 60 * 1000); // 30 minutes
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  const allowWa =
    orgRow && SUBSCRIPTION_PLANS[orgRow.subscriptionTier].allowWhatsapp;

  let count = 0;
  for (const entry of waitingRows) {
    const claimToken = `WL-${crypto.randomBytes(16).toString("hex")}`;
    await conn
      .update(waitlists)
      .set({
        status: "NOTIFIED",
        claimToken,
        claimExpiresAt: expiresAt,
        notifiedAt: now,
      })
      .where(eq(waitlists.id, entry.id));

    const claimUrl = `${appUrl}/e/${eventRow.slug}?claim=${claimToken}`;

    await sendNotification(
      {
        channel: "EMAIL",
        recipient: entry.email,
        subject: `Tiket Tersedia: ${eventRow.title} (Berlaku 30 Menit)`,
        body: `Kabar baik! Kursi/tiket untuk ${eventRow.title} kembali tersedia. Klaim sebelum ${expiresAt.toISOString()} melalui tautan: ${claimUrl}`,
        eventId,
        metadata: { waitlistId: entry.id, claimToken, claimUrl },
      },
      conn
    );

    if (allowWa && entry.phone) {
      await sendNotification(
        {
          channel: "WHATSAPP",
          recipient: entry.phone,
          subject: `Waitlist ${eventRow.title}`,
          body: `Tiket ${eventRow.title} tersedia sekarang (berlaku 30 menit): ${claimUrl}`,
          eventId,
          metadata: { waitlistId: entry.id, claimToken, claimUrl },
        },
        conn
      );
    }
    count += 1;
  }

  return count;
}

/**
 * Atomic checkout & seat-locking transaction (0% double-booking & 0% GA overselling).
 * Uses `SELECT ... FOR UPDATE SKIP LOCKED` for seats and `SELECT ... FOR UPDATE` for tiers/promos.
 */
export async function createLockedOrder(input: CreateOrderInput) {
  const now = new Date();

  const orderData = await db.transaction(async (tx) => {
    // 1. Load event + organizer
    const [eventRow] = await tx
      .select()
      .from(events)
      .where(eq(events.id, input.eventId))
      .limit(1);

    if (!eventRow) {
      throw new AppError("Event tidak ditemukan.", 404, "EVENT_NOT_FOUND");
    }
    if (eventRow.status !== "PUBLISHED") {
      throw new AppError("Event belum dibuka untuk pemesanan.", 400, "EVENT_NOT_PUBLISHED");
    }

    const [orgRow] = await tx
      .select()
      .from(organizers)
      .where(eq(organizers.id, eventRow.organizerId))
      .limit(1);

    if (!orgRow) {
      throw new AppError("Organizer event tidak ditemukan.", 404);
    }

    // 2. Lock all involved ticket_tiers in deterministic ID order (prevents deadlocks)
    const uniqueTierIds = [...new Set(input.items.map((i) => i.tierId))].sort();
    const tierRowsRes = await tx.execute<{
      id: string;
      event_id: string;
      name: string;
      price: string;
      quota: number;
      locked_count: number;
      sold_count: number;
      is_seated: boolean;
      sale_start_at: Date | null;
      sale_end_at: Date | null;
    }>(sql`
      SELECT id, event_id, name, price, quota, locked_count, sold_count, is_seated, sale_start_at, sale_end_at
      FROM ticket_tiers
      WHERE id IN (${sql.join(uniqueTierIds.map((id) => sql`${id}::uuid`), sql`, `)})
        AND event_id = ${eventRow.id}::uuid
      ORDER BY id ASC
      FOR UPDATE
    `);

    const tierMap = new Map(tierRowsRes.rows.map((r) => [r.id, r]));
    if (tierMap.size !== uniqueTierIds.length) {
      throw new AppError("Salah satu kategori tiket tidak valid untuk event ini.", 400);
    }

    // Check KYC gate for paid orders
    let subtotal = 0;
    const requestedSeatIds: string[] = [];
    const seatToTierMap = new Map<string, string>();
    const gaReservations = new Map<string, number>();

    for (const item of input.items) {
      const tier = tierMap.get(item.tierId)!;
      if (tier.sale_start_at && new Date(tier.sale_start_at) > now) {
        throw new AppError(`Penjualan tiket ${tier.name} belum dimulai.`, 400);
      }
      if (tier.sale_end_at && new Date(tier.sale_end_at) < now) {
        throw new AppError(`Periode penjualan tiket ${tier.name} sudah berakhir.`, 400);
      }

      const unitPrice = Number(tier.price);
      if (tier.is_seated) {
        if (!item.seatIds || item.seatIds.length !== item.quantity) {
          throw new AppError(
            `Kategori ${tier.name} mewajibkan pemilihan kursi sesuai jumlah tiket.`,
            400
          );
        }
        for (const sid of item.seatIds) {
          if (seatToTierMap.has(sid)) {
            throw new AppError("Kursi yang sama tidak boleh dipilih dua kali.", 400);
          }
          seatToTierMap.set(sid, tier.id);
          requestedSeatIds.push(sid);
        }
      } else {
        const currentQty = gaReservations.get(tier.id) ?? 0;
        gaReservations.set(tier.id, currentQty + item.quantity);
      }

      subtotal += unitPrice * item.quantity;
    }

    if (subtotal > 0 && orgRow.kycStatus !== "APPROVED") {
      throw new AppError(
        "Pembayaran untuk Organizer ini belum aktif (menunggu verifikasi KYC Super Admin).",
        403,
        "KYC_REQUIRED"
      );
    }

    // 3. Atomic Seat Lock using FOR UPDATE SKIP LOCKED (exact TRD concurrency algorithm)
    const lockMinutes = Math.max(1, eventRow.seatLockMinutes || 10);
    const expiresAt = new Date(now.getTime() + lockMinutes * 60 * 1000);

    if (requestedSeatIds.length > 0) {
      const sortedSeatIds = [...requestedSeatIds].sort();
      const lockRes = await tx.execute<{ id: string; tier_id: string }>(sql`
        SELECT id, tier_id FROM seats
        WHERE id IN (${sql.join(sortedSeatIds.map((id) => sql`${id}::uuid`), sql`, `)})
          AND event_id = ${eventRow.id}::uuid
          AND (
            status = 'AVAILABLE'
            OR (status = 'LOCKED' AND locked_until < ${now})
          )
        ORDER BY id ASC
        FOR UPDATE SKIP LOCKED
      `);

      if (lockRes.rows.length !== sortedSeatIds.length) {
        throw new AppError(
          "Satu atau lebih kursi yang Anda pilih baru saja dikunci atau dibeli peserta lain. Silakan pilih kursi lain.",
          409,
          "SEAT_CONFLICT"
        );
      }

      // Verify every locked seat belongs to the declared tier
      for (const s of lockRes.rows) {
        if (seatToTierMap.get(s.id) !== s.tier_id) {
          throw new AppError("Kursi tidak cocok dengan tier tiket yang dipilih.", 400);
        }
      }
    }

    // 4. Atomic General Admission quota reservation
    for (const [tierId, qty] of gaReservations.entries()) {
      const tier = tierMap.get(tierId)!;
      const available = tier.quota - tier.sold_count - tier.locked_count;
      if (available < qty) {
        throw new AppError(
          `Stok tiket ${tier.name} tidak mencukupi (tersisa ${Math.max(0, available)}).`,
          409,
          "QUOTA_EXCEEDED"
        );
      }
      await tx.execute(sql`
        UPDATE ticket_tiers
        SET locked_count = locked_count + ${qty}
        WHERE id = ${tierId}::uuid
      `);
    }

    // 5. Promo code validation & atomic increment
    let promoId: string | null = null;
    let discountAmount = 0;

    if (input.promoCode && input.promoCode.trim().length > 0) {
      const codeUpper = input.promoCode.trim().toUpperCase();
      const promoRes = await tx.execute<{
        id: string;
        discount_type: string;
        discount_value: string;
        max_uses: number | null;
        max_uses_per_user: number | null;
        used_count: number;
        applicable_tier_ids_json: string[] | null;
        valid_until: Date | null;
      }>(sql`
        SELECT id, discount_type, discount_value, max_uses, max_uses_per_user, used_count, applicable_tier_ids_json, valid_until
        FROM promo_codes
        WHERE event_id = ${eventRow.id}::uuid AND code = ${codeUpper}
        FOR UPDATE
      `);

      const promo = promoRes.rows[0];
      if (!promo) {
        throw new AppError("Kode promo tidak ditemukan untuk event ini.", 400, "INVALID_PROMO");
      }
      if (promo.valid_until && new Date(promo.valid_until) < now) {
        throw new AppError("Kode promo sudah kadaluarsa.", 400, "PROMO_EXPIRED");
      }
      if (promo.max_uses !== null && promo.used_count >= promo.max_uses) {
        throw new AppError("Kuota penggunaan kode promo sudah habis.", 400, "PROMO_EXHAUSTED");
      }
      if (promo.max_uses_per_user !== null) {
        const userUsesRes = await tx.execute<{ cnt: string }>(sql`
          SELECT COUNT(*)::text AS cnt FROM orders
          WHERE user_id = ${input.userId}::uuid
            AND promo_code_id = ${promo.id}::uuid
            AND payment_status IN ('PENDING', 'PAID', 'PARTIALLY_REFUNDED')
        `);
        const userUses = Number(userUsesRes.rows[0]?.cnt ?? "0");
        if (userUses >= promo.max_uses_per_user) {
          throw new AppError(
            "Anda sudah mencapai batas maksimal penggunaan kode promo ini.",
            400,
            "PROMO_USER_LIMIT"
          );
        }
      }

      // Calculate eligible subtotal based on applicableTierIds
      let eligibleSubtotal = 0;
      for (const item of input.items) {
        const tier = tierMap.get(item.tierId)!;
        const allowedTiers = promo.applicable_tier_ids_json;
        if (!allowedTiers || allowedTiers.length === 0 || allowedTiers.includes(tier.id)) {
          eligibleSubtotal += Number(tier.price) * item.quantity;
        }
      }

      if (eligibleSubtotal <= 0) {
        throw new AppError(
          "Kode promo tidak berlaku untuk kategori tiket yang dipilih.",
          400,
          "PROMO_TIER_MISMATCH"
        );
      }

      const dVal = Number(promo.discount_value);
      if (promo.discount_type === "PERCENTAGE") {
        discountAmount = Math.round((eligibleSubtotal * Math.min(100, dVal)) / 100);
      } else {
        discountAmount = Math.min(eligibleSubtotal, dVal);
      }

      promoId = promo.id;
      await tx.execute(sql`
        UPDATE promo_codes SET used_count = used_count + 1 WHERE id = ${promo.id}::uuid
      `);
    }

    // 6. Compute platform commission fee & total
    const netSubtotal = Math.max(0, subtotal - discountAmount);
    const commissionPct = Number(orgRow.commissionRate || "5");
    const platformFee =
      netSubtotal > 0 ? Math.round((netSubtotal * commissionPct) / 100) : 0;
    const totalAmount = netSubtotal + platformFee;

    // 7. Create Order
    const [createdOrder] = await tx
      .insert(orders)
      .values({
        userId: input.userId,
        eventId: eventRow.id,
        promoCodeId: promoId,
        subtotal: subtotal.toFixed(2),
        discountAmount: discountAmount.toFixed(2),
        platformFee: platformFee.toFixed(2),
        totalAmount: totalAmount.toFixed(2),
        paymentStatus: "PENDING",
        buyerName: input.buyerName,
        buyerEmail: input.buyerEmail,
        buyerPhone: input.buyerPhone || null,
        expiresAt,
      })
      .returning();

    if (!createdOrder) {
      throw new AppError("Gagal membuat pesanan.", 500);
    }

    // 8. Lock seats with lockedByOrderId + insert order_items with pro-rata netUnitPrice
    if (requestedSeatIds.length > 0) {
      await tx
        .update(seats)
        .set({
          status: "LOCKED",
          lockedUntil: expiresAt,
          lockedBySession: input.sessionKey,
          lockedByOrderId: createdOrder.id,
        })
        .where(inArray(seats.id, requestedSeatIds));
    }

    const discountRatio = subtotal > 0 ? discountAmount / subtotal : 0;
    const orderItemRows: Array<typeof orderItems.$inferInsert> = [];

    for (const item of input.items) {
      const tier = tierMap.get(item.tierId)!;
      const unitPrice = Number(tier.price);
      const netUnit = Math.max(0, Math.round(unitPrice * (1 - discountRatio)));

      if (tier.is_seated && item.seatIds) {
        item.seatIds.forEach((seatId, idx) => {
          const att = item.attendees?.[idx];
          orderItemRows.push({
            orderId: createdOrder.id,
            tierId: tier.id,
            seatId,
            quantity: 1,
            unitPrice: unitPrice.toFixed(2),
            netUnitPrice: netUnit.toFixed(2),
            attendeeName: att?.name || input.buyerName,
            attendeeEmail: att?.email || input.buyerEmail,
          });
        });
      } else {
        for (let i = 0; i < item.quantity; i++) {
          const att = item.attendees?.[i];
          orderItemRows.push({
            orderId: createdOrder.id,
            tierId: tier.id,
            seatId: null,
            quantity: 1,
            unitPrice: unitPrice.toFixed(2),
            netUnitPrice: netUnit.toFixed(2),
            attendeeName: att?.name || input.buyerName,
            attendeeEmail: att?.email || input.buyerEmail,
          });
        }
      }
    }

    await tx.insert(orderItems).values(orderItemRows);

    // 9. Mark waitlist entry converted if claimToken provided
    if (input.waitlistClaimToken) {
      await tx
        .update(waitlists)
        .set({ status: "CONVERTED" })
        .where(
          and(
            eq(waitlists.claimToken, input.waitlistClaimToken),
            eq(waitlists.status, "NOTIFIED")
          )
        );
    }

    // Build itemized breakdown for payment gateway (Midtrans item_details)
    const lineItems: PaymentLineItem[] = input.items.map((item) => {
      const tier = tierMap.get(item.tierId)!;
      return {
        id: tier.id.slice(0, 36),
        name: `${eventRow.title.slice(0, 24)} - ${tier.name.slice(0, 20)}`,
        price: Math.round(Number(tier.price)),
        quantity: item.quantity,
      };
    });
    if (discountAmount > 0) {
      lineItems.push({
        id: "PROMO-DISCOUNT",
        name: input.promoCode
          ? `Diskon Promo (${input.promoCode.toUpperCase()})`
          : "Diskon Promo",
        price: -Math.round(discountAmount),
        quantity: 1,
      });
    }
    if (platformFee > 0) {
      lineItems.push({
        id: "PLATFORM-FEE",
        name: "Biaya Layanan Platform",
        price: Math.round(platformFee),
        quantity: 1,
      });
    }

    return {
      order: createdOrder,
      eventTitle: eventRow.title,
      lockMinutes,
      totalAmount,
      lineItems,
      isFreeOrder: totalAmount === 0,
    };
  });

  // Perform external Payment Gateway call OUTSIDE the Postgres lock transaction
  // so seat locks are never held open during third-party network I/O.
  let intent;
  try {
    intent = await createPaymentIntent({
      orderId: orderData.order.id,
      amount: orderData.totalAmount,
      buyerName: input.buyerName,
      buyerEmail: input.buyerEmail,
      buyerPhone: input.buyerPhone,
      eventTitle: orderData.eventTitle,
      lockMinutes: orderData.lockMinutes,
      lineItems: orderData.lineItems,
    });
  } catch (err) {
    // Roll back locked seats & GA reservation cleanly if payment gateway fails
    await cancelAndReleasePendingOrder(orderData.order.id, "CANCELLED");
    throw err;
  }

  await db
    .update(orders)
    .set({
      paymentRef: intent.paymentRef,
      paymentProvider: intent.provider,
      paymentToken: intent.paymentToken,
      paymentRedirectUrl: intent.paymentRedirectUrl,
    })
    .where(eq(orders.id, orderData.order.id));

  // Free orders (Rp 0) finalize immediately
  if (orderData.isFreeOrder) {
    await finalizePaidOrder(
      orderData.order.id,
      intent.paymentRef,
      input.userId,
      input.ipAddress ?? null
    );
  }

  return {
    order: {
      ...orderData.order,
      paymentRef: intent.paymentRef,
      paymentProvider: intent.provider,
      paymentToken: intent.paymentToken,
      paymentRedirectUrl: intent.paymentRedirectUrl,
    },
    eventTitle: orderData.eventTitle,
    checkoutUrl: intent.checkoutUrl,
    isFreeOrder: orderData.isFreeOrder,
  };
}

/**
 * Atomically cancels/expires a PENDING order, frees locked seats & GA locked_count,
 * and triggers 30-minute waitlist claim notifications.
 */
export async function cancelAndReleasePendingOrder(
  orderId: string,
  finalStatus: "EXPIRED" | "CANCELLED" | "FAILED" = "CANCELLED"
): Promise<boolean> {
  const releasedTiers: Array<{
    eventId: string;
    tierId: string;
    slots: number;
  }> = [];

  const transitioned = await db.transaction(async (tx) => {
    const orderRes = await tx.execute<{
      id: string;
      event_id: string;
      payment_status: string;
    }>(sql`
      SELECT id, event_id, payment_status FROM orders
      WHERE id = ${orderId}::uuid
      FOR UPDATE
    `);

    const ord = orderRes.rows[0];
    if (!ord || ord.payment_status !== "PENDING") return false;

    await tx
      .update(orders)
      .set({ paymentStatus: finalStatus })
      .where(eq(orders.id, ord.id));

    const items = await tx
      .select()
      .from(orderItems)
      .where(eq(orderItems.orderId, ord.id));

    const seatIds: string[] = [];
    for (const item of items) {
      if (item.seatId) {
        seatIds.push(item.seatId);
      } else {
        await tx.execute(sql`
          UPDATE ticket_tiers
          SET locked_count = GREATEST(0, locked_count - ${item.quantity})
          WHERE id = ${item.tierId}::uuid
        `);
      }
      releasedTiers.push({
        eventId: ord.event_id,
        tierId: item.tierId,
        slots: item.quantity,
      });
    }

    if (seatIds.length > 0) {
      await tx
        .update(seats)
        .set({
          status: "AVAILABLE",
          lockedUntil: null,
          lockedBySession: null,
          lockedByOrderId: null,
        })
        .where(and(inArray(seats.id, seatIds), eq(seats.status, "LOCKED")));
    }

    return true;
  });

  if (transitioned) {
    for (const r of releasedTiers) {
      await notifyWaitlistForTier(r.eventId, r.tierId, r.slots);
    }
  }

  return transitioned;
}

/**
 * Idempotently finalizes a PAID order: converts LOCKED seats -> SOLD, increments tier sold_count,
 * mints cryptographically signed HMAC QR E-Tickets, sends Email/WhatsApp notifications, and writes audit log.
 */
export async function finalizePaidOrder(
  orderId: string,
  paymentRef: string,
  actorUserId?: string,
  ipAddress?: string | null
) {
  return db.transaction(async (tx) => {
    const orderRes = await tx.execute<{
      id: string;
      user_id: string;
      event_id: string;
      payment_status: string;
      buyer_name: string;
      buyer_email: string;
      buyer_phone: string | null;
      total_amount: string;
    }>(sql`
      SELECT id, user_id, event_id, payment_status, buyer_name, buyer_email, buyer_phone, total_amount
      FROM orders
      WHERE id = ${orderId}::uuid
      FOR UPDATE
    `);

    const orderRow = orderRes.rows[0];
    if (!orderRow) {
      throw new AppError("Order tidak ditemukan.", 404);
    }

    // Idempotent: already paid
    if (orderRow.payment_status === "PAID") {
      const existingTickets = await tx
        .select()
        .from(tickets)
        .where(eq(tickets.orderId, orderId));
      return { alreadyPaid: true, tickets: existingTickets };
    }

    if (orderRow.payment_status !== "PENDING") {
      throw new AppError(
        `Order berstatus ${orderRow.payment_status} dan tidak dapat dibayar.`,
        409
      );
    }

    const [eventRow] = await tx
      .select()
      .from(events)
      .where(eq(events.id, orderRow.event_id))
      .limit(1);

    if (!eventRow) {
      throw new AppError("Event tidak ditemukan.", 404);
    }

    const [orgRow] = await tx
      .select()
      .from(organizers)
      .where(eq(organizers.id, eventRow.organizerId))
      .limit(1);

    const items = await tx
      .select()
      .from(orderItems)
      .where(eq(orderItems.orderId, orderId));

    const now = new Date();

    // Update order -> PAID
    await tx
      .update(orders)
      .set({
        paymentStatus: "PAID",
        paymentRef,
        paidAt: now,
      })
      .where(eq(orders.id, orderId));

    // Update seats -> SOLD & ticket_tiers -> sold_count
    const tierSoldAdd = new Map<string, { total: number; ga: number }>();
    const seatIds: string[] = [];

    for (const item of items) {
      const prev = tierSoldAdd.get(item.tierId) ?? { total: 0, ga: 0 };
      prev.total += item.quantity;
      if (item.seatId) {
        seatIds.push(item.seatId);
      } else {
        prev.ga += item.quantity;
      }
      tierSoldAdd.set(item.tierId, prev);
    }

    if (seatIds.length > 0) {
      await tx
        .update(seats)
        .set({
          status: "SOLD",
          lockedUntil: null,
        })
        .where(inArray(seats.id, seatIds));
    }

    for (const [tierId, counts] of tierSoldAdd.entries()) {
      await tx.execute(sql`
        UPDATE ticket_tiers
        SET
          sold_count = sold_count + ${counts.total},
          locked_count = GREATEST(0, locked_count - ${counts.ga})
        WHERE id = ${tierId}::uuid
      `);
    }

    // Mint cryptographically signed HMAC QR E-Tickets
    const mintedTickets: Array<typeof tickets.$inferSelect> = [];
    for (const item of items) {
      const ticketId = crypto.randomUUID();
      const qrPayload = signTicketQr(ticketId, orderRow.event_id);
      const qrTokenHash = hashQrPayload(qrPayload);

      const [inserted] = await tx
        .insert(tickets)
        .values({
          id: ticketId,
          orderId,
          orderItemId: item.id,
          eventId: orderRow.event_id,
          tierId: item.tierId,
          seatId: item.seatId,
          attendeeName: item.attendeeName,
          attendeeEmail: item.attendeeEmail,
          customAnswersJson: item.customAnswersJson,
          qrPayload,
          qrTokenHash,
          status: "VALID",
        })
        .returning();

      if (inserted) mintedTickets.push(inserted);
    }

    // Send Email & optional WhatsApp E-Ticket notification
    await sendNotification(
      {
        channel: "EMAIL",
        recipient: orderRow.buyer_email,
        subject: `E-Ticket Anda untuk ${eventRow.title}`,
        body: `Halo ${orderRow.buyer_name}, pembayaran Anda sebesar Rp ${Number(orderRow.total_amount).toLocaleString("id-ID")} telah berhasil. ${mintedTickets.length} E-Ticket QR telah terbit di menu My Tickets.`,
        eventId: eventRow.id,
        orderId,
        metadata: {
          ticketIds: mintedTickets.map((t) => t.id),
          paymentRef,
        },
      },
      tx
    );

    const allowWa =
      orgRow && SUBSCRIPTION_PLANS[orgRow.subscriptionTier].allowWhatsapp;
    if (allowWa && orderRow.buyer_phone) {
      await sendNotification(
        {
          channel: "WHATSAPP",
          recipient: orderRow.buyer_phone,
          subject: `E-Ticket ${eventRow.title}`,
          body: `Pembayaran berhasil! ${mintedTickets.length} E-Ticket QR untuk ${eventRow.title} sudah aktif di akun Ticketiki Anda (Ref: ${paymentRef}).`,
          eventId: eventRow.id,
          orderId,
          metadata: { ticketCount: mintedTickets.length },
        },
        tx
      );
    }

    await recordAuditLog(
      {
        organizerId: eventRow.organizerId,
        eventId: eventRow.id,
        actorId: actorUserId || orderRow.user_id,
        action: "ORDER_PAID",
        entityType: "order",
        entityId: orderId,
        metadata: {
          paymentRef,
          ticketCount: mintedTickets.length,
          totalAmount: orderRow.total_amount,
        },
        ipAddress: ipAddress ?? null,
      },
      tx
    );

    return { alreadyPaid: false, tickets: mintedTickets };
  });
}
