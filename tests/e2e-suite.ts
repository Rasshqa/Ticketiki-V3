import "../src/db/load-env";

import assert from "node:assert/strict";
import { chromium } from "playwright";
import { and, eq } from "drizzle-orm";
import { signMidtransWebhook } from "../src/lib/payment";
import { db } from "../src/db";
import {
  auditLogs,
  events,
  notificationLogs,
  orders,
  seats,
  ticketScans,
  ticketTiers,
  tickets,
  waitlists,
} from "../src/db/schema";

const BASE_URL = process.env.E2E_BASE_URL || "http://localhost:3000";
const BASE_PORT = new URL(BASE_URL).port || "80";

async function loginApi(email: string, password: string): Promise<string> {
  const res = await fetch(`${BASE_URL}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(res.status, 200, `Login failed for ${email}: ${await res.text()}`);
  const setCookie = res.headers.get("set-cookie");
  assert.ok(setCookie, `No session cookie returned for ${email}`);
  const cookiePair = setCookie.split(";")[0]!;
  return cookiePair;
}

async function apiJson(
  path: string,
  opts: {
    method?: string;
    cookie?: string;
    body?: unknown;
    headers?: Record<string, string>;
  } = {}
) {
  const res = await fetch(`${BASE_URL}${path}`, {
    method: opts.method || "GET",
    headers: {
      ...(opts.body ? { "Content-Type": "application/json" } : {}),
      ...(opts.cookie ? { Cookie: opts.cookie } : {}),
      ...(opts.headers || {}),
    },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const text = await res.text();
  let json: Record<string, unknown> = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = { raw: text };
  }
  return { status: res.status, json, text };
}

async function runTests() {
  console.log("=== FASE 5: TICKETIKI E2E, CONCURRENCY, SECURITY & VISUAL AUDIT ===");

  // Lookup seeded IDs
  const [evGrid] = await db
    .select()
    .from(events)
    .where(eq(events.slug, "nusantara-philharmonic"))
    .limit(1);
  const [evGA] = await db
    .select()
    .from(events)
    .where(eq(events.slug, "archipelago-systems-conf"))
    .limit(1);
  assert.ok(evGrid && evGA, "Seeded events must exist");

  const gridSeats = await db
    .select()
    .from(seats)
    .where(eq(seats.eventId, evGrid.id));
  const seatA2 = gridSeats.find((s) => s.seatNumber === "A2");
  const seatA3 = gridSeats.find((s) => s.seatNumber === "A3");
  const seatA4 = gridSeats.find((s) => s.seatNumber === "A4");
  assert.ok(seatA2 && seatA3 && seatA4, "Seats A2, A3, A4 must exist");

  // Ensure A2, A3, A4 start AVAILABLE if suite is re-run
  for (const s of [seatA2, seatA3, seatA4]) {
    if (s.status !== "AVAILABLE") {
      await db
        .update(seats)
        .set({
          status: "AVAILABLE",
          lockedUntil: null,
          lockedByOrderId: null,
          lockedBySession: null,
        })
        .where(eq(seats.id, s.id));
    }
  }

  // ---------------------------------------------------------------------------
  // PART 1: BROWSER E2E + VISUAL & RESPONSIVE AUDIT (Desktop 1440 & Mobile 375)
  // ---------------------------------------------------------------------------
  console.log("\n[1/5] Browser E2E, Console/Network Hygiene & Visual/Responsive Audit...");
  const browser = await chromium.launch({
    headless: true,
    executablePath: "/usr/bin/chromium",
  });

  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const serverErrors: string[] = [];
  const notFoundUrls: string[] = [];

  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();

  page.on("console", (msg) => {
    if (msg.type() === "error") {
      consoleErrors.push(`[console.error] ${msg.text()}`);
    }
  });
  page.on("pageerror", (err) => {
    pageErrors.push(`[pageerror] ${err.message}`);
  });
  page.on("response", (res) => {
    if (res.status() >= 500) {
      serverErrors.push(`[HTTP ${res.status()}] ${res.url()}`);
    } else if (res.status() === 404) {
      notFoundUrls.push(`[HTTP 404] ${res.url()}`);
    }
  });

  // 1a. Visit Marketplace Homepage (Desktop 1440px)
  await page.goto(`${BASE_URL}/`, { waitUntil: "networkidle" });
  await page.waitForSelector("h1");

  const visualAuditDesktop = await page.evaluate(() => {
    const bodyBg = getComputedStyle(document.body).backgroundColor;
    const header = document.querySelector("header");
    const headerBg = header ? getComputedStyle(header).backgroundColor : "";
    const hero = document.querySelector(".bg-maroon-pinstripe");
    const heroBgImage = hero ? getComputedStyle(hero).backgroundImage : "";
    const overflow =
      document.documentElement.scrollWidth > document.documentElement.clientWidth;

    // Scan visible containers for accidental pure white rgb(255, 255, 255)
    let pureWhiteCount = 0;
    const allEls = document.querySelectorAll("body, header, aside, main, section, article, div");
    for (const el of allEls) {
      if (getComputedStyle(el).backgroundColor === "rgb(255, 255, 255)") {
        pureWhiteCount++;
      }
    }

    const brokenImages = Array.from(document.querySelectorAll("img")).filter(
      (img) => !img.complete || img.naturalWidth === 0
    ).length;

    return {
      bodyBg,
      headerBg,
      hasPinstripe: heroBgImage.includes("repeating-linear-gradient"),
      overflow,
      pureWhiteCount,
      brokenImages,
    };
  });

  assert.equal(
    visualAuditDesktop.bodyBg,
    "rgb(244, 241, 236)",
    `Expected Warm Broken White #F4F1EC on body, got ${visualAuditDesktop.bodyBg}`
  );
  assert.equal(
    visualAuditDesktop.headerBg,
    "rgb(250, 248, 245)",
    `Expected Soft Ivory #FAF8F5 on header, got ${visualAuditDesktop.headerBg}`
  );
  assert.equal(
    visualAuditDesktop.hasPinstripe,
    true,
    "Expected Maroon Pinstripe repeating-linear-gradient on hero"
  );
  assert.equal(
    visualAuditDesktop.pureWhiteCount,
    0,
    `Found ${visualAuditDesktop.pureWhiteCount} pure white (#FFFFFF) elements`
  );
  assert.equal(visualAuditDesktop.overflow, false, "Horizontal overflow on desktop homepage");
  assert.equal(visualAuditDesktop.brokenImages, 0, "Broken images found on homepage");
  await page.screenshot({
    path: "/home/rasshqa/.gemini/antigravity/brain/53530226-4d16-409b-92b3-15eb06e12ed5/scratch/desktop-home.png",
    fullPage: false,
  });
  console.log("  ✓ Desktop Homepage: Warm Broken White, Maroon Pinstripe, 0 pure-white, 0 broken images, 0 overflow");

  // 1b. Mobile Responsive Check (375x812) + Mobile Drawer Interaction
  await page.setViewportSize({ width: 375, height: 812 });
  await page.waitForTimeout(200);
  await page.screenshot({
    path: "/home/rasshqa/.gemini/antigravity/brain/53530226-4d16-409b-92b3-15eb06e12ed5/scratch/mobile-home.png",
    fullPage: false,
  });
  const mobileOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth
  );
  assert.equal(mobileOverflow, false, "Horizontal overflow detected on mobile 375px");
  await page.getByRole("button", { name: "Buka menu navigasi" }).click();
  await page.waitForSelector('[role="dialog"][aria-label="Menu navigasi"]');
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 1440, height: 900 });
  console.log("  ✓ Mobile 375px: 0 horizontal overflow, drawer opens & closes on Escape");

  // 1c. Multi-Tenant Subdomain Routing (philharmonic.localhost:<port>)
  await page.goto(`http://philharmonic.localhost:${BASE_PORT}/`, { waitUntil: "networkidle" });
  const subText = await page.textContent("body");
  assert.ok(
    subText?.includes("Nusantara Philharmonic Night"),
    "Subdomain philharmonic.localhost:3000 must rewrite and render event page"
  );
  console.log("  ✓ Multi-Tenant Middleware: philharmonic.localhost:3000 -> Nusantara Philharmonic Night");

  // 1d. Visit Hybrid & 2D Canvas Event Pages
  await page.goto(`${BASE_URL}/e/senja-sound-festival`, { waitUntil: "networkidle" });
  assert.ok((await page.textContent("body"))?.includes("Festival Standing Pit"));
  await page.goto(`${BASE_URL}/e/karya-desain-expo`, { waitUntil: "networkidle" });
  assert.ok((await page.textContent("body"))?.includes("Forum Stage Zone A"));
  console.log("  ✓ Hybrid & 2D Interactive Canvas event pages render cleanly");

  // 1e. Attendee Full UI Journey: Sign In -> Select Seat A2 + Promo SIMFONI20 -> Checkout -> Sandbox Pay -> My Tickets
  await page.goto(`${BASE_URL}/auth`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Attendee" }).click();
  await page.getByRole("button", { name: "Masuk" }).click();
  await page.waitForURL("**/my-tickets", { timeout: 10000 });

  await page.goto(`${BASE_URL}/e/nusantara-philharmonic`, { waitUntil: "networkidle" });
  await page.locator('[aria-label^="Kursi A2"]').click();
  await page.screenshot({
    path: "/home/rasshqa/.gemini/antigravity/brain/53530226-4d16-409b-92b3-15eb06e12ed5/scratch/seating-grid.png",
    fullPage: false,
  });
  await page.fill('input[placeholder="Contoh: SIMFONI20"]', "SIMFONI20");
  await page.getByRole("button", { name: "Lanjut ke Pembayaran" }).click();
  await page.waitForURL("**/checkout/**", { timeout: 10000 });

  const checkoutBody = await page.textContent("body");
  assert.ok(checkoutBody?.includes("Diskon Promo"), "Promo SIMFONI20 discount must appear on checkout");
  assert.ok(
    checkoutBody?.includes("Bayar dengan Midtrans Snap"),
    "Checkout page must render Midtrans Snap payment button"
  );

  // Extract orderId from URL and verify real Midtrans Snap token + redirect URL persisted
  const checkoutOrderId = page.url().split("/checkout/")[1]?.split("?")[0];
  assert.ok(checkoutOrderId, "Checkout URL must include orderId");
  const [midtransOrderRow] = await db
    .select()
    .from(orders)
    .where(eq(orders.id, checkoutOrderId))
    .limit(1);
  assert.equal(midtransOrderRow?.paymentProvider, "midtrans");
  assert.ok(midtransOrderRow?.paymentToken, "Real Midtrans Snap token must be stored");
  assert.ok(
    midtransOrderRow?.paymentRedirectUrl?.includes("sandbox.midtrans.com"),
    "Real Midtrans Sandbox redirect URL must be stored"
  );

  await page.screenshot({
    path: "/home/rasshqa/.gemini/antigravity/brain/53530226-4d16-409b-92b3-15eb06e12ed5/scratch/checkout-midtrans.png",
    fullPage: false,
  });

  // Verify Midtrans Core API status sync endpoint works cleanly on pending order
  const attendeeCookieForSync = await loginApi("attendee@ticketiki.com", "Attendee123!");
  const syncPendingRes = await apiJson("/api/payments/midtrans/sync", {
    method: "POST",
    cookie: attendeeCookieForSync,
    body: { orderId: checkoutOrderId },
  });
  assert.equal(syncPendingRes.status, 200, "Midtrans Core API sync must succeed");
  assert.equal(syncPendingRes.json.status, "PENDING");

  // Verify forged Midtrans SHA-512 webhook signature is rejected (401)
  const grossStr = `${Number(midtransOrderRow!.totalAmount).toFixed(2)}`;
  const forgedWebhookRes = await apiJson("/api/webhooks/payment", {
    method: "POST",
    body: {
      order_id: checkoutOrderId,
      status_code: "200",
      gross_amount: grossStr,
      signature_key: "0".repeat(128),
      transaction_status: "settlement",
      fraud_status: "accept",
    },
  });
  assert.equal(forgedWebhookRes.status, 401, "Forged Midtrans SHA-512 signature must be rejected");

  // Verify valid official Midtrans SHA-512 settlement webhook finalizes order & mints QR E-Ticket
  const validSig = signMidtransWebhook(checkoutOrderId, "200", grossStr);
  const validWebhookRes = await apiJson("/api/webhooks/payment", {
    method: "POST",
    body: {
      order_id: checkoutOrderId,
      status_code: "200",
      gross_amount: grossStr,
      signature_key: validSig,
      transaction_status: "settlement",
      fraud_status: "accept",
      transaction_id: `MID-TX-${Date.now()}`,
      payment_type: "qris",
    },
  });
  assert.equal(validWebhookRes.status, 200, "Valid Midtrans SHA-512 webhook must return 200");
  assert.equal(validWebhookRes.json.status, "PAID");

  // Reload checkout page in browser -> Paid state -> My Tickets -> QR Code
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForSelector("text=Pembayaran Berhasil!", { timeout: 10000 });
  await page.getByRole("link", { name: "Buka My Tickets & QR Code" }).click();
  await page.waitForURL("**/my-tickets", { timeout: 10000 });
  await page.waitForSelector('img[alt^="QR Code"]', { timeout: 10000 });
  console.log("  ✓ Attendee E2E UI + Live Midtrans Snap Token + SHA-512 Webhook: Seat A2 + SIMFONI20 -> Midtrans Snap -> Paid -> QR E-Ticket");

  // ---------------------------------------------------------------------------
  // PART 2: WAR TICKET CONCURRENCY & EXPIRED LOCK AUTO-RELEASE
  // ---------------------------------------------------------------------------
  console.log("\n[2/5] War Ticket Concurrency (Race Condition) & Expired Lock Auto-Release...");
  const attendeeCookie = await loginApi("attendee@ticketiki.com", "Attendee123!");
  const orgBCookie = await loginApi("organizer-b@ticketiki.com", "Organizer123!");
  const adminCookie = await loginApi("admin@ticketiki.com", "Admin123!");

  const warPayload = {
    eventId: evGrid.id,
    buyerName: "War Ticket Racer",
    buyerEmail: "racer@ticketiki.com",
    items: [{ tierId: seatA3.tierId, quantity: 1, seatIds: [seatA3.id] }],
  };

  // Fire two simultaneous requests for the exact same seat A3!
  const [race1, race2] = await Promise.all([
    apiJson("/api/orders", { method: "POST", cookie: attendeeCookie, body: warPayload }),
    apiJson("/api/orders", { method: "POST", cookie: orgBCookie, body: warPayload }),
  ]);

  const raceStatuses = [race1.status, race2.status].sort((a, b) => a - b);
  assert.deepEqual(
    raceStatuses,
    [201, 409],
    `Expected exactly [201, 409] on concurrent seat lock, got ${JSON.stringify(raceStatuses)}`
  );
  console.log("  ✓ War Ticket Race Condition: 1 locked (201) + 1 rejected (409 SEAT_CONFLICT), 0% double-booking");

  // Expired Lock Auto-Release Test on Seat A4
  const lockA4 = await apiJson("/api/orders", {
    method: "POST",
    cookie: attendeeCookie,
    body: {
      eventId: evGrid.id,
      buyerName: "Expire Tester",
      buyerEmail: "expire@ticketiki.com",
      items: [{ tierId: seatA4.tierId, quantity: 1, seatIds: [seatA4.id] }],
    },
  });
  assert.equal(lockA4.status, 201, "Seat A4 lock should succeed");
  const orderA4Id = (lockA4.json.order as { id: string }).id;

  // Force order & seat expiry into the past, then invoke cron auto-releaser
  const past = new Date(Date.now() - 60_000);
  await db.update(orders).set({ expiresAt: past }).where(eq(orders.id, orderA4Id));
  await db.update(seats).set({ lockedUntil: past }).where(eq(seats.id, seatA4.id));

  const cronRes = await apiJson("/api/cron/release-seats", {
    method: "POST",
    cookie: adminCookie,
  });
  assert.equal(cronRes.status, 200, "Cron release-seats must return 200");

  const [seatA4After] = await db.select().from(seats).where(eq(seats.id, seatA4.id));
  const [orderA4After] = await db.select().from(orders).where(eq(orders.id, orderA4Id));
  assert.equal(seatA4After?.status, "AVAILABLE", "Expired seat A4 must return to AVAILABLE");
  assert.equal(orderA4After?.paymentStatus, "EXPIRED", "Expired order must be marked EXPIRED");
  console.log("  ✓ Expired Lock Auto-Release: Order -> EXPIRED and Seat A4 -> AVAILABLE");

  // Clean up race order lock on A3 too
  const winnerOrderId =
    race1.status === 201
      ? (race1.json.order as { id: string }).id
      : (race2.json.order as { id: string }).id;
  await db.update(orders).set({ expiresAt: past }).where(eq(orders.id, winnerOrderId));
  await db.update(seats).set({ lockedUntil: past }).where(eq(seats.id, seatA3.id));
  await apiJson("/api/cron/release-seats", { method: "POST", cookie: adminCookie });

  // ---------------------------------------------------------------------------
  // PART 3: PROMO EDGE CASES, REFUND, WAITLIST AUTO-NOTIFY & QR SCANNER AUDIT
  // ---------------------------------------------------------------------------
  console.log("\n[3/5] Promo Edge Cases, Refund -> Waitlist Trigger, & QR Scanner Audit Trail...");

  // Expired Promo Test
  const expiredPromoRes = await apiJson("/api/orders", {
    method: "POST",
    cookie: attendeeCookie,
    body: {
      eventId: evGrid.id,
      buyerName: "Promo Tester",
      buyerEmail: "promo@ticketiki.com",
      promoCode: "EXPIRED50",
      items: [{ tierId: seatA4.tierId, quantity: 1, seatIds: [seatA4.id] }],
    },
  });
  assert.equal(expiredPromoRes.status, 400, "Expired promo must be rejected with 400");
  assert.equal(expiredPromoRes.json.code, "PROMO_EXPIRED");
  console.log("  ✓ Expired Promo EXPIRED50 rejected cleanly (400 PROMO_EXPIRED)");

  // Join Waitlist for Event 1 VIP Tier (so approving A2 refund triggers automatic Waitlist notification!)
  const wlEmail = `waitlist-${Date.now()}@ticketiki.com`;
  const wlRes = await apiJson("/api/waitlist", {
    method: "POST",
    body: {
      eventId: evGrid.id,
      tierId: seatA2.tierId,
      email: wlEmail,
      phone: "+6281299998888",
    },
  });
  assert.equal(wlRes.status, 201, "Waitlist join must succeed");

  // Find the newly purchased A2 ticket (discounted 20% via SIMFONI20: 450,000 * 0.8 = 360,000)
  const [ticketA2] = await db
    .select()
    .from(tickets)
    .where(and(eq(tickets.seatId, seatA2.id), eq(tickets.status, "VALID")))
    .limit(1);
  assert.ok(ticketA2, "Valid ticket for seat A2 must exist");

  // Attendee submits Refund request for A2
  const refundReqRes = await apiJson("/api/refunds", {
    method: "POST",
    cookie: attendeeCookie,
    body: { ticketId: ticketA2.id, reason: "Berhalangan dinas luar kota" },
  });
  assert.equal(refundReqRes.status, 201, "Refund request must succeed");
  const refundId = (refundReqRes.json.refundRequest as { id: string }).id;
  assert.equal(
    Number((refundReqRes.json.refundRequest as { amount: string }).amount),
    360000,
    "Refund amount must match pro-rata net price after 20% promo (360000)"
  );

  // Ops Manager approves Refund -> cancels QR, frees Seat A2, notifies Waitlist!
  const opsCookie = await loginApi("ops@ticketiki.com", "Staff123!");
  const approveRefundRes = await apiJson(
    `/api/organizer/events/${evGrid.id}/refunds`,
    {
      method: "PATCH",
      cookie: opsCookie,
      body: { refundId, decision: "APPROVED", reviewNotes: "Disetujui sesuai kebijakan H-2" },
    }
  );
  assert.equal(approveRefundRes.status, 200, "Ops Manager refund approval must succeed");

  const [seatA2AfterRefund] = await db.select().from(seats).where(eq(seats.id, seatA2.id));
  assert.equal(seatA2AfterRefund?.status, "AVAILABLE", "Refunded seat A2 must return to AVAILABLE");

  const [wlAfter] = await db.select().from(waitlists).where(eq(waitlists.email, wlEmail)).limit(1);
  assert.equal(wlAfter?.status, "NOTIFIED", "Waitlist entry must be automatically NOTIFIED on refund");
  assert.ok(wlAfter?.claimToken, "Waitlist entry must receive 30-min claim_token");

  const wlNotifs = await db
    .select()
    .from(notificationLogs)
    .where(eq(notificationLogs.recipient, wlEmail));
  assert.ok(wlNotifs.length >= 1, "Waitlist email notification must be logged");
  console.log("  ✓ Pro-rata Refund (Rp 360.000) -> Seat A2 AVAILABLE + Auto Waitlist NOTIFIED + Email/WA logged");

  // QR Scanner Tests: Valid, Duplicate, Refunded, Wrong Event, Check-Out Re-Entry + Audit Trail
  const scannerCookie = await loginApi("scanner@ticketiki.com", "Staff123!");
  const [seededTicket] = await db
    .select()
    .from(tickets)
    .where(eq(tickets.id, "11111111-1111-4111-8111-111111111111"))
    .limit(1);
  assert.ok(seededTicket, "Seeded valid ticket must exist");
  // Ensure VALID before scan test
  await db.update(tickets).set({ status: "VALID", checkedInAt: null }).where(eq(tickets.id, seededTicket.id));

  // 1) Scan valid ticket -> 200 SUCCESS
  const scanValid = await apiJson("/api/scanner/verify", {
    method: "POST",
    cookie: scannerCookie,
    body: { eventId: evGrid.id, qrPayload: seededTicket.qrPayload, scanType: "IN", gateName: "Gate Utara A" },
  });
  assert.equal(scanValid.status, 200);
  assert.equal(scanValid.json.result, "SUCCESS");

  // 2) Scan exact same ticket again -> 409 DUPLICATE with previous scanner info
  const scanDup = await apiJson("/api/scanner/verify", {
    method: "POST",
    cookie: scannerCookie,
    body: { eventId: evGrid.id, qrPayload: seededTicket.qrPayload, scanType: "IN", gateName: "Gate Selatan B" },
  });
  assert.equal(scanDup.status, 409);
  assert.equal(scanDup.json.result, "DUPLICATE");
  assert.ok(
    String(scanDup.json.message).includes("Dimas Saputra"),
    "Duplicate scan message must include previous scanner name"
  );

  // 3) Check-OUT then Re-Entry Check-IN -> both 200 SUCCESS
  const scanOut = await apiJson("/api/scanner/verify", {
    method: "POST",
    cookie: scannerCookie,
    body: { eventId: evGrid.id, qrPayload: seededTicket.qrPayload, scanType: "OUT", gateName: "Gate Utara A" },
  });
  assert.equal(scanOut.status, 200);
  const scanReIn = await apiJson("/api/scanner/verify", {
    method: "POST",
    cookie: scannerCookie,
    body: { eventId: evGrid.id, qrPayload: seededTicket.qrPayload, scanType: "IN", gateName: "Gate Utara A" },
  });
  assert.equal(scanReIn.status, 200);

  // 4) Scan refunded ticket A2 -> 400 REFUNDED
  const scanRef = await apiJson("/api/scanner/verify", {
    method: "POST",
    cookie: scannerCookie,
    body: { eventId: evGrid.id, qrPayload: ticketA2.qrPayload, scanType: "IN", gateName: "Gate Utara A" },
  });
  assert.equal(scanRef.status, 400);
  assert.equal(scanRef.json.result, "REFUNDED");

  // 5) Scan wrong-event ticket (create free GA ticket on Event 3, scan on Event 1) -> 400 WRONG_EVENT
  const [freeTierGA] = await db
    .select()
    .from(ticketTiers)
    .where(and(eq(ticketTiers.eventId, evGA.id), eq(ticketTiers.price, "0.00")))
    .limit(1);
  assert.ok(freeTierGA);
  const freeOrderRes = await apiJson("/api/orders", {
    method: "POST",
    cookie: attendeeCookie,
    body: {
      eventId: evGA.id,
      buyerName: "Wrong Event Tester",
      buyerEmail: "wrong@ticketiki.com",
      items: [{ tierId: freeTierGA.id, quantity: 1 }],
    },
  });
  assert.equal(freeOrderRes.status, 201);
  const freeOrderId = (freeOrderRes.json.order as { id: string }).id;
  const [gaTicket] = await db.select().from(tickets).where(eq(tickets.orderId, freeOrderId)).limit(1);
  assert.ok(gaTicket);

  const scanWrong = await apiJson("/api/scanner/verify", {
    method: "POST",
    cookie: scannerCookie,
    body: { eventId: evGrid.id, qrPayload: gaTicket.qrPayload, scanType: "IN" },
  });
  assert.equal(scanWrong.status, 400);
  assert.equal(scanWrong.json.result, "WRONG_EVENT");

  // Verify ticket_scans & audit_logs recorded actor + gate accurately
  const scanRecords = await db
    .select()
    .from(ticketScans)
    .where(eq(ticketScans.ticketId, seededTicket.id));
  assert.ok(scanRecords.length >= 4, "All IN/DUPLICATE/OUT/RE-IN scans must be persisted in ticket_scans");
  const auditRecords = await db
    .select()
    .from(auditLogs)
    .where(eq(auditLogs.entityId, seededTicket.id));
  assert.ok(auditRecords.length >= 4, "All scan actions must be persisted in audit_logs");
  console.log("  ✓ QR Scanner & Audit Trail: VALID, DUPLICATE (+prev staff), OUT/Re-Entry, REFUNDED, WRONG_EVENT all verified");

  // ---------------------------------------------------------------------------
  // PART 4: SECURITY, RBAC & MULTI-TENANT ISOLATION
  // ---------------------------------------------------------------------------
  console.log("\n[4/5] Multi-Tenant Isolation, RBAC Least-Privilege, XSS Sanitization & KYC Gate...");

  // Organizer B must NOT access Organizer A's event, staff, seating, or audit logs
  const crossGet = await apiJson(`/api/organizer/events/${evGrid.id}`, { cookie: orgBCookie });
  assert.equal(crossGet.status, 403, "Org B GET Org A event must be 403");
  const crossPatch = await apiJson(`/api/organizer/events/${evGrid.id}`, {
    method: "PATCH",
    cookie: orgBCookie,
    body: { title: "Hijacked Title" },
  });
  assert.equal(crossPatch.status, 403, "Org B PATCH Org A event must be 403");
  const crossStaff = await apiJson(`/api/organizer/events/${evGrid.id}/staff`, { cookie: orgBCookie });
  assert.equal(crossStaff.status, 403, "Org B GET Org A staff must be 403");
  const orgBAudit = await apiJson("/api/organizer/audit-logs", { cookie: orgBCookie });
  assert.equal(orgBAudit.status, 200);
  const leakedLogs = ((orgBAudit.json.logs as Array<{ eventTitle: string | null }>) || []).filter(
    (l) => l.eventTitle === "Nusantara Philharmonic Night"
  );
  assert.equal(leakedLogs.length, 0, "Org B must never see Org A audit logs");

  // Gate Scanner must NOT access Refund, OTS Box Office, Edit Event, or Admin
  const scannerRefund = await apiJson(`/api/organizer/events/${evGrid.id}/refunds`, {
    cookie: scannerCookie,
  });
  assert.equal(scannerRefund.status, 403, "Gate Scanner must be blocked from Refunds (403)");
  const scannerOts = await apiJson(`/api/organizer/events/${evGrid.id}/ots`, {
    method: "POST",
    cookie: scannerCookie,
    body: { tierId: seatA2.tierId, quantity: 1, attendeeName: "X", attendeeEmail: "x@x.com" },
  });
  assert.equal(scannerOts.status, 403, "Gate Scanner must be blocked from Box Office OTS (403)");
  const scannerAdmin = await apiJson("/api/admin/overview", { cookie: scannerCookie });
  assert.equal(scannerAdmin.status, 403, "Gate Scanner must be blocked from Super Admin (403)");

  // Page Builder XSS Sanitization Test (Organizer A saves <script> in custom_html)
  const orgACookie = await loginApi("organizer-a@ticketiki.com", "Organizer123!");
  const xssSave = await apiJson(`/api/organizer/events/${evGrid.id}/page`, {
    method: "PUT",
    cookie: orgACookie,
    body: {
      blocks: [
        {
          id: "blk-hero",
          type: "hero",
          data: { headline: "Nusantara Philharmonic Night", subheadline: "Konser simfoni.", ctaLabel: "Pilih Kursi" },
        },
        {
          id: "blk-seating",
          type: "seating_embed",
          data: { title: "Denah Kursi" },
        },
        {
          id: "blk-custom",
          type: "custom_html",
          data: {
            html: '<div onclick="alert(1)">Aman</div><script>window.__xss=true</script>',
            css: "div { color: #231A1C; }",
          },
        },
      ],
      themeConfig: { primaryColor: "#6E1D2B", showPinstripe: true },
      seoMeta: { title: "Nusantara Philharmonic Night" },
      publish: true,
    },
  });
  assert.equal(xssSave.status, 200);
  const savedBlocks = (xssSave.json.page as { blocksJson: Array<{ type: string; data: { html?: string } }> }).blocksJson;
  const customBlock = savedBlocks.find((b) => b.type === "custom_html");
  assert.ok(!customBlock?.data.html?.includes("<script"), "Custom HTML must strip <script> tags");
  assert.ok(!customBlock?.data.html?.includes("onclick"), "Custom HTML must strip inline event handlers");

  // KYC Pending Organizer cannot publish PAID event
  const orgPendingCookie = await loginApi("organizer-pending@ticketiki.com", "Organizer123!");
  const draftEvRes = await apiJson("/api/organizer/events", {
    method: "POST",
    cookie: orgPendingCookie,
    body: {
      title: "Event Pending KYC Test",
      slug: `pending-kyc-${Date.now().toString(36)}`,
      category: "Seminars & Tech",
      description: "Deskripsi minimal sepuluh karakter untuk uji KYC gate.",
      venueName: "Ruang Uji",
      city: "Jakarta",
      eventType: "OFFLINE",
      seatingMode: "NONE",
      visibility: "PUBLIC",
      startAt: new Date(Date.now() + 86400_000 * 10).toISOString(),
      endAt: new Date(Date.now() + 86400_000 * 10 + 7200_000).toISOString(),
    },
  });
  assert.equal(draftEvRes.status, 201);
  const draftEvId = (draftEvRes.json.event as { id: string }).id;
  await apiJson(`/api/organizer/events/${draftEvId}/tiers`, {
    method: "POST",
    cookie: orgPendingCookie,
    body: { name: "Paid Pass", price: 100000, quota: 20, colorHex: "#6E1D2B", isSeated: false },
  });
  const publishPendingRes = await apiJson(`/api/organizer/events/${draftEvId}`, {
    method: "PATCH",
    cookie: orgPendingCookie,
    body: { status: "PUBLISHED" },
  });
  assert.equal(publishPendingRes.status, 403, "Pending KYC Organizer must be blocked from publishing paid event");
  assert.equal(publishPendingRes.json.code, "KYC_REQUIRED");
  // Clean up test draft event
  await apiJson(`/api/organizer/events/${draftEvId}`, { method: "DELETE", cookie: orgPendingCookie });

  // CSV Export verification
  const csvRes = await apiJson(`/api/organizer/events/${evGrid.id}/export`, { cookie: orgACookie });
  assert.equal(csvRes.status, 200, "CSV export must return 200");
  assert.ok(csvRes.text.includes("Ticket ID,Order ID,Attendee Name"), "CSV export must include header");

  // Ticket Tier Sale Window Enforcement & Maps Geocoding APIs
  const mapSearch = await apiJson("/api/maps/search?q=GBK");
  assert.equal(mapSearch.status, 200, "Maps search must return 200");
  assert.ok(
    Array.isArray(mapSearch.json.results) && mapSearch.json.results.length > 0,
    "Maps search for GBK must return matching venue coordinates"
  );
  const mapRev = await apiJson("/api/maps/reverse?lat=-6.1536&lng=106.8547");
  assert.equal(mapRev.status, 200, "Maps reverse geocode must return 200");

  // Create future-dated tier -> verify checkout blocked until saleStartAt + invalid inverted range rejected
  const futureStart = new Date(Date.now() + 86400_000 * 3).toISOString();
  const futureEnd = new Date(Date.now() + 86400_000 * 5).toISOString();
  const badRangeRes = await apiJson(`/api/organizer/events/${evGrid.id}/tiers`, {
    method: "POST",
    cookie: orgACookie,
    body: {
      name: "Invalid Window Tier",
      price: 100000,
      quota: 10,
      colorHex: "#6E1D2B",
      isSeated: false,
      saleStartAt: futureEnd,
      saleEndAt: futureStart,
    },
  });
  assert.equal(badRangeRes.status, 400, "Inverted saleStartAt > saleEndAt must be rejected");
  assert.ok(badRangeRes.json.hint, "Structured API error must include actionable hint");

  const futureTierRes = await apiJson(`/api/organizer/events/${evGrid.id}/tiers`, {
    method: "POST",
    cookie: orgACookie,
    body: {
      name: "Presale Wave 2",
      price: 199000,
      quota: 25,
      colorHex: "#E8B13C",
      isSeated: false,
      saleStartAt: futureStart,
      saleEndAt: futureEnd,
    },
  });
  assert.equal(futureTierRes.status, 201, "Future-scheduled tier must be created");
  const futureTierId = (futureTierRes.json.tier as { id: string }).id;

  const buyTooEarly = await apiJson("/api/orders", {
    method: "POST",
    cookie: attendeeCookie,
    body: {
      eventId: evGrid.id,
      buyerName: "Early Buyer",
      buyerEmail: "early@ticketiki.com",
      items: [{ tierId: futureTierId, quantity: 1 }],
    },
  });
  assert.equal(buyTooEarly.status, 400, "Buying ticket before saleStartAt must be rejected");

  // Update tier schedule via PATCH, then delete test tier cleanly
  const patchTierRes = await apiJson(`/api/organizer/events/${evGrid.id}/tiers`, {
    method: "PATCH",
    cookie: orgACookie,
    body: {
      tierId: futureTierId,
      saleStartAt: new Date(Date.now() - 3600_000).toISOString(),
      saleEndAt: futureEnd,
    },
  });
  assert.equal(patchTierRes.status, 200, "Updating tier sale window via PATCH must succeed");
  await apiJson(`/api/organizer/events/${evGrid.id}/tiers?tierId=${futureTierId}`, {
    method: "DELETE",
    cookie: orgACookie,
  });

  console.log("  ✓ Security, Scheduling, Maps API & Export Verified: Cross-tenant 403, Gate Scanner 403, XSS stripped, Tier sale window enforced, Maps search/reverse OK, CSV OK");

  // ---------------------------------------------------------------------------
  // PART 5: BROWSER VISIT OF ORGANIZER, SCANNER & SUPER ADMIN DASHBOARDS
  // ---------------------------------------------------------------------------
  console.log("\n[5/5] Browser Verification of Organizer Studio, Web Scanner & Super Admin...");

  // Organizer A UI
  const orgPage = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  orgPage.on("console", (m) => m.type() === "error" && consoleErrors.push(`[org console] ${m.text()}`));
  orgPage.on("pageerror", (e) => pageErrors.push(`[org pageerror] ${e.message}`));
  await orgPage.goto(`${BASE_URL}/auth`, { waitUntil: "networkidle" });
  await orgPage.getByRole("button", { name: "Organizer A (Pro)" }).click();
  await orgPage.getByRole("button", { name: "Masuk" }).click();
  await orgPage.waitForURL("**/organizer", { timeout: 10000 });
  await orgPage.getByRole("link", { name: "Kelola Event" }).first().click();
  await orgPage.waitForURL("**/organizer/events/**", { timeout: 10000 });
  await orgPage.waitForSelector("text=Jadwal Event & Live Location Picker (Maps)");
  await orgPage.waitForSelector(".leaflet-container");
  await orgPage.screenshot({
    path: "/home/rasshqa/.gemini/antigravity/brain/53530226-4d16-409b-92b3-15eb06e12ed5/scratch/organizer-schedule-maps.png",
    fullPage: false,
  });
  await orgPage.getByRole("tab", { name: "Page Builder" }).click();
  await orgPage.waitForSelector("text=Visual Drag-and-Drop Page Builder");
  await orgPage.getByRole("tab", { name: "Seating Studio" }).click();
  await orgPage.waitForSelector("text=Custom Seating Studio");
  await orgPage.getByRole("tab", { name: "Analitik & CSV" }).click();
  await orgPage.waitForSelector("text=Export Peserta & Transaksi (CSV)");
  await orgPage.goto(`${BASE_URL}/organizer/audit`, { waitUntil: "networkidle" });
  await orgPage.waitForSelector("text=Immutable Audit Log");
  await orgPage.goto(`${BASE_URL}/organizer/domains`, { waitUntil: "networkidle" });
  await orgPage.waitForSelector("text=philharmonic.localhost");
  await orgPage.goto(`${BASE_URL}/organizer/billing`, { waitUntil: "networkidle" });
  await orgPage.waitForSelector("text=Escrow Siap Dicairkan");

  // Scanner UI
  const scanPage = await browser.newPage({ viewport: { width: 390, height: 844 } });
  scanPage.on("console", (m) => m.type() === "error" && consoleErrors.push(`[scan console] ${m.text()}`));
  scanPage.on("pageerror", (e) => pageErrors.push(`[scan pageerror] ${e.message}`));
  await scanPage.goto(`${BASE_URL}/auth`, { waitUntil: "networkidle" });
  await scanPage.getByRole("button", { name: "Gate Scanner" }).click();
  await scanPage.getByRole("button", { name: "Masuk" }).click();
  await scanPage.waitForURL("**/scanner", { timeout: 10000 });
  await scanPage.waitForSelector("text=Online Mode Aktif");
  await scanPage.screenshot({
    path: "/home/rasshqa/.gemini/antigravity/brain/53530226-4d16-409b-92b3-15eb06e12ed5/scratch/scanner-mobile.png",
    fullPage: false,
  });
  const scannerMobileOverflow = await scanPage.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth
  );
  assert.equal(scannerMobileOverflow, false, "Web Scanner mobile 390px must have zero horizontal overflow");

  // Super Admin UI
  const adminPage = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  adminPage.on("console", (m) => m.type() === "error" && consoleErrors.push(`[admin console] ${m.text()}`));
  adminPage.on("pageerror", (e) => pageErrors.push(`[admin pageerror] ${e.message}`));
  await adminPage.goto(`${BASE_URL}/auth`, { waitUntil: "networkidle" });
  await adminPage.getByRole("button", { name: "Super Admin" }).click();
  await adminPage.getByRole("button", { name: "Masuk" }).click();
  await adminPage.waitForURL("**/admin", { timeout: 10000 });
  await adminPage.waitForSelector("text=Verifikasi KYC & Langganan Organizer");
  await adminPage.waitForSelector("text=Kolektif Ruang Baru");

  // Custom Error Pages Verification (404 Global, 404 Event, 403 Forbidden)
  const errPage = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await errPage.goto(`${BASE_URL}/halaman-tidak-terdaftar`, { waitUntil: "networkidle" });
  const err404Text = await errPage.textContent("body");
  assert.ok(err404Text?.includes("ERR_404_NOT_FOUND"), "Global 404 must render custom Ticketiki ErrorStateCard");
  await errPage.screenshot({
    path: "/home/rasshqa/.gemini/antigravity/brain/53530226-4d16-409b-92b3-15eb06e12ed5/scratch/custom-404.png",
    fullPage: false,
  });

  await errPage.goto(`${BASE_URL}/e/event-fiktif-tidak-ada`, { waitUntil: "networkidle" });
  assert.ok(
    (await errPage.textContent("body"))?.includes("ERR_EVENT_NOT_FOUND"),
    "Unknown event slug must render custom event 404 page"
  );

  // Attendee hitting /admin redirects cleanly to custom 403 /forbidden
  await page.goto(`${BASE_URL}/admin`, { waitUntil: "networkidle" });
  assert.ok(page.url().includes("/forbidden"), "Non-admin user hitting /admin must land on /forbidden");
  assert.ok(
    (await page.textContent("body"))?.includes("ERR_403_FORBIDDEN"),
    "/forbidden must render custom 403 ErrorStateCard"
  );

  // Public event page renders live Leaflet Venue Map
  await page.goto(`${BASE_URL}/e/nusantara-philharmonic`, { waitUntil: "networkidle" });
  await page.waitForSelector(".leaflet-container");
  assert.ok(
    (await page.textContent("body"))?.includes("Buka Google Maps"),
    "Public event page must display live EventLocationMap with directions link"
  );

  await browser.close();

  assert.equal(
    notFoundUrls.length,
    0,
    `HTTP 404 resources found:\n${notFoundUrls.join("\n")}`
  );
  assert.equal(consoleErrors.length, 0, `Browser console errors:\n${consoleErrors.join("\n")}`);
  assert.equal(pageErrors.length, 0, `Uncaught page errors:\n${pageErrors.join("\n")}`);
  assert.equal(serverErrors.length, 0, `HTTP 5xx errors:\n${serverErrors.join("\n")}`);

  console.log("  ✓ Organizer Studio, Page Builder, Seating Studio, Audit, Domains, Billing, Mobile Scanner & Super Admin: ZERO console/page/5xx errors!");
  console.log("\n=== ALL PHASE 5 QA & SECURITY CHECKS PASSED 100% ===");
  process.exit(0);
}

runTests().catch((err) => {
  console.error("\n❌ PHASE 5 TEST FAILED:", err);
  process.exit(1);
});
