import "../src/db/load-env";

import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import { and, eq } from "drizzle-orm";
import { db } from "../src/db";
import { events, orders, seats } from "../src/db/schema";
import { signMidtransWebhook } from "../src/lib/payment";

const BASE_URL = process.env.REPORT_BASE_URL || "http://localhost:3099";
const OUT_DIR =
  "/home/rasshqa/.gemini/antigravity/brain/53530226-4d16-409b-92b3-15eb06e12ed5/scratch/report-shots";

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const shot = (name: string) => path.join(OUT_DIR, name);

  // Ensure seat A2 is AVAILABLE before capturing seating & checkout flow
  const [evGrid] = await db
    .select()
    .from(events)
    .where(eq(events.slug, "nusantara-philharmonic"))
    .limit(1);
  if (!evGrid) throw new Error("Seeded event nusantara-philharmonic missing");

  const [seatA2] = await db
    .select()
    .from(seats)
    .where(and(eq(seats.eventId, evGrid.id), eq(seats.seatNumber, "A2")))
    .limit(1);
  if (seatA2 && seatA2.status !== "AVAILABLE") {
    await db
      .update(seats)
      .set({
        status: "AVAILABLE",
        lockedUntil: null,
        lockedByOrderId: null,
        lockedBySession: null,
      })
      .where(eq(seats.id, seatA2.id));
  }

  const browser = await chromium.launch({
    headless: true,
    executablePath: "/usr/bin/chromium",
  });

  const ctx = await browser.newContext({ viewport: { width: 1366, height: 840 } });
  const page = await ctx.newPage();

  // 1. Landing Page
  await page.goto(`${BASE_URL}/`, { waitUntil: "networkidle" });
  await page.waitForSelector("h1");
  await page.screenshot({ path: shot("01-landing.png"), fullPage: false });

  // 2. Login + Google OAuth
  await page.goto(`${BASE_URL}/auth`, { waitUntil: "networkidle" });
  await page.waitForSelector("text=Lanjutkan dengan Google");
  await page.screenshot({ path: shot("02-login-google.png"), fullPage: false });

  // Log in as Attendee
  await page.getByRole("button", { name: "Attendee" }).click();
  await page.getByRole("button", { name: "Masuk" }).click();
  await page.waitForURL("**/my-tickets", { timeout: 10000 });

  // 3. Pilih Event (Event Detail Hero + Countdown)
  await page.goto(`${BASE_URL}/e/nusantara-philharmonic`, { waitUntil: "networkidle" });
  await page.waitForSelector("h1");
  await page.screenshot({ path: shot("03-pilih-event.png"), fullPage: false });

  // 4. Pilih Kursi (Interactive Grid Seating Map with Seat A2 selected)
  const seatEl = page.locator('[aria-label^="Kursi A2"]');
  await seatEl.scrollIntoViewIfNeeded();
  await seatEl.click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: shot("04-pilih-kursi.png"), fullPage: false });

  // 14. Public Event Venue Map (OpenStreetMap + Google Maps button)
  const mapHeading = page.locator("text=Lokasi Venue & Peta").first();
  if (await mapHeading.count()) {
    await mapHeading.scrollIntoViewIfNeeded();
    await page.waitForTimeout(600);
    await page.screenshot({ path: shot("14-public-map.png"), fullPage: false });
  }

  // 5. Checkout (with Promo SIMFONI20 + Midtrans Snap Panel)
  await page.fill('input[placeholder="Contoh: SIMFONI20"]', "SIMFONI20");
  await page.getByRole("button", { name: "Lanjut ke Pembayaran" }).click();
  await page.waitForURL("**/checkout/**", { timeout: 10000 });
  await page.waitForSelector("text=Bayar dengan Midtrans Snap");
  await page.waitForTimeout(600);
  await page.screenshot({ path: shot("05-checkout-midtrans.png"), fullPage: false });

  // 6. Pembayaran (Simulate official Midtrans SHA-512 settlement webhook -> Paid confirmation)
  const orderId = page.url().split("/checkout/")[1]?.split("?")[0]!;
  const [ordRow] = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
  if (ordRow) {
    const grossStr = `${Number(ordRow.totalAmount).toFixed(2)}`;
    const sig = signMidtransWebhook(orderId, "200", grossStr);
    await fetch(`${BASE_URL}/api/webhooks/payment`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        order_id: orderId,
        status_code: "200",
        gross_amount: grossStr,
        signature_key: sig,
        transaction_status: "settlement",
        fraud_status: "accept",
        transaction_id: `MID-DOC-${Date.now()}`,
        payment_type: "qris",
      }),
    });
    await page.reload({ waitUntil: "networkidle" });
    await page.waitForSelector("text=Pembayaran Berhasil!");
    await page.screenshot({ path: shot("06-pembayaran-lunas.png"), fullPage: false });
  }

  // 7. E-Ticket
  await page.goto(`${BASE_URL}/my-tickets`, { waitUntil: "networkidle" });
  await page.waitForSelector('img[alt^="QR Code"]');
  await page.screenshot({ path: shot("07-eticket.png"), fullPage: false });

  // 8. Gate Scanner (Sign in as Gate Scanner)
  const scanCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const scanPage = await scanCtx.newPage();
  await scanPage.goto(`${BASE_URL}/auth`, { waitUntil: "networkidle" });
  await scanPage.getByRole("button", { name: "Gate Scanner" }).click();
  await scanPage.getByRole("button", { name: "Masuk" }).click();
  await scanPage.waitForURL("**/scanner", { timeout: 10000 });
  await scanPage.waitForSelector("text=Online Mode Aktif");
  await scanPage.screenshot({ path: shot("08-gate-scanner.png"), fullPage: false });
  await scanCtx.close();

  // 9, 10, 11. Organizer Studio (Schedule + Live Location Picker Maps, Page Builder, Seating Studio)
  const orgCtx = await browser.newContext({ viewport: { width: 1366, height: 840 } });
  const orgPage = await orgCtx.newPage();
  await orgPage.goto(`${BASE_URL}/auth`, { waitUntil: "networkidle" });
  await orgPage.getByRole("button", { name: "Organizer A (Pro)" }).click();
  await orgPage.getByRole("button", { name: "Masuk" }).click();
  await orgPage.waitForURL("**/organizer", { timeout: 10000 });
  await orgPage.goto(`${BASE_URL}/organizer/events/${evGrid.id}`, { waitUntil: "networkidle" });
  await orgPage.waitForSelector("text=Jadwal Event & Live Location Picker (Maps)");
  await orgPage.waitForTimeout(800);
  await orgPage.screenshot({ path: shot("09-organizer-maps.png"), fullPage: false });

  await orgPage.getByRole("tab", { name: "Page Builder" }).click();
  await orgPage.waitForSelector("text=Visual Drag-and-Drop Page Builder");
  await orgPage.screenshot({ path: shot("10-page-builder.png"), fullPage: false });

  await orgPage.getByRole("tab", { name: "Seating Studio" }).click();
  await orgPage.waitForSelector("text=Custom Seating Studio");
  await orgPage.screenshot({ path: shot("11-seating-studio.png"), fullPage: false });
  await orgCtx.close();

  // 12. Super Admin Panel
  const adminCtx = await browser.newContext({ viewport: { width: 1366, height: 840 } });
  const adminPage = await adminCtx.newPage();
  await adminPage.goto(`${BASE_URL}/auth`, { waitUntil: "networkidle" });
  await adminPage.getByRole("button", { name: "Super Admin" }).click();
  await adminPage.getByRole("button", { name: "Masuk" }).click();
  await adminPage.waitForURL("**/admin", { timeout: 10000 });
  await adminPage.waitForSelector("text=Verifikasi KYC & Langganan Organizer");
  await adminPage.screenshot({ path: shot("12-super-admin.png"), fullPage: false });
  await adminCtx.close();

  // 13. Custom Error Page (404)
  await page.goto(`${BASE_URL}/halaman-tidak-ditemukan`, { waitUntil: "networkidle" });
  await page.waitForSelector("text=ERR_404_NOT_FOUND");
  await page.screenshot({ path: shot("13-custom-error.png"), fullPage: false });

  // 15, 16, 17. Mobile Responsive Layout Screenshots (390x844)
  const mobCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const mobPage = await mobCtx.newPage();
  await mobPage.goto(`${BASE_URL}/`, { waitUntil: "networkidle" });
  await mobPage.waitForSelector("h1");
  await mobPage.screenshot({ path: shot("15-mobile-landing.png"), fullPage: false });

  await mobPage.goto(`${BASE_URL}/e/nusantara-philharmonic`, { waitUntil: "networkidle" });
  await mobPage.locator('[aria-label^="Kursi A2"]').scrollIntoViewIfNeeded();
  await mobPage.waitForTimeout(300);
  await mobPage.screenshot({ path: shot("16-mobile-seating.png"), fullPage: false });

  await mobPage.goto(`${BASE_URL}/auth`, { waitUntil: "networkidle" });
  await mobPage.getByRole("button", { name: "Gate Scanner" }).click();
  await mobPage.getByRole("button", { name: "Masuk" }).click();
  await mobPage.waitForURL("**/scanner", { timeout: 10000 });
  await mobPage.waitForSelector("text=Online Mode Aktif");
  await mobPage.screenshot({ path: shot("17-mobile-scanner.png"), fullPage: false });
  await mobCtx.close();

  // Reset seat A2 back to AVAILABLE so demo DB stays clean
  if (seatA2) {
    await db
      .update(seats)
      .set({
        status: "AVAILABLE",
        lockedUntil: null,
        lockedByOrderId: null,
        lockedBySession: null,
      })
      .where(eq(seats.id, seatA2.id));
  }

  await browser.close();
  console.log("Captured all 14 report screenshots to", OUT_DIR);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
