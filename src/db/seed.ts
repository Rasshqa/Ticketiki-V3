import "./load-env";

import { eq } from "drizzle-orm";
import { db } from "./index";
import {
  users,
  organizers,
  domains,
  events,
  eventPages,
  eventStaff,
  venueLayouts,
  ticketTiers,
  seats,
  promoCodes,
  orders,
  orderItems,
  tickets,
  subscriptions,
  auditLogs,
  type PageBlock,
  type VenueCanvasElement,
} from "./schema";
import { hashPassword } from "../lib/auth";
import { STAFF_ROLE_PERMISSIONS } from "../lib/rbac";
import { signTicketQr, hashQrPayload } from "../lib/qr";

async function upsertUser(
  email: string,
  name: string,
  password: string,
  globalRole: "SUPER_ADMIN" | "ORGANIZER" | "USER",
  phone?: string
) {
  const existing = await db
    .select()
    .from(users)
    .where(eq(users.email, email))
    .limit(1);
  if (existing[0]) return existing[0];

  const passwordHash = await hashPassword(password);
  const [created] = await db
    .insert(users)
    .values({ email, name, passwordHash, globalRole, phone: phone ?? null })
    .returning();
  if (!created) throw new Error(`Failed to seed user ${email}`);
  return created;
}

async function upsertOrganizer(input: {
  ownerId: string;
  name: string;
  slug: string;
  subscriptionTier: "STARTER" | "PRO" | "ENTERPRISE";
  commissionRate: string;
  kycStatus: string;
  bankName: string;
  accountNumber: string;
  accountHolder: string;
}) {
  const existing = await db
    .select()
    .from(organizers)
    .where(eq(organizers.slug, input.slug))
    .limit(1);
  if (existing[0]) return existing[0];

  const [created] = await db
    .insert(organizers)
    .values({
      ownerId: input.ownerId,
      name: input.name,
      slug: input.slug,
      subscriptionTier: input.subscriptionTier,
      commissionRate: input.commissionRate,
      kycStatus: input.kycStatus,
      kycDocumentUrl: `/docs/kyc-${input.slug}.pdf`,
      payoutBankJson: {
        bankName: input.bankName,
        accountNumber: input.accountNumber,
        accountHolder: input.accountHolder,
      },
    })
    .returning();
  if (!created) throw new Error(`Failed to seed organizer ${input.slug}`);
  return created;
}

async function main() {
  console.log("Seeding Ticketiki database (idempotent)...");

  // 1. Users for every role
  const adminUser = await upsertUser(
    "admin@ticketiki.com",
    "Nadia Kusuma (Super Admin)",
    "Admin123!",
    "SUPER_ADMIN",
    "+628110000001"
  );
  const orgAUser = await upsertUser(
    "organizer-a@ticketiki.com",
    "Raka Pratama",
    "Organizer123!",
    "ORGANIZER",
    "+628110000002"
  );
  const orgBUser = await upsertUser(
    "organizer-b@ticketiki.com",
    "Sinta Dewi",
    "Organizer123!",
    "ORGANIZER",
    "+628110000003"
  );
  const orgPendingUser = await upsertUser(
    "organizer-pending@ticketiki.com",
    "Bima Mahendra",
    "Organizer123!",
    "ORGANIZER",
    "+628110000004"
  );
  const scannerUser = await upsertUser(
    "scanner@ticketiki.com",
    "Dimas Saputra",
    "Staff123!",
    "USER",
    "+628110000005"
  );
  const boxOfficeUser = await upsertUser(
    "boxoffice@ticketiki.com",
    "Larasati Putri",
    "Staff123!",
    "USER",
    "+628110000006"
  );
  const opsUser = await upsertUser(
    "ops@ticketiki.com",
    "Arief Wibowo",
    "Staff123!",
    "USER",
    "+628110000007"
  );
  const attendeeUser = await upsertUser(
    "attendee@ticketiki.com",
    "Kirana Maharani",
    "Attendee123!",
    "USER",
    "+6281234567890"
  );

  // 2. Organizers (Tenant A = PRO Approved, Tenant B = STARTER Approved, Tenant C = PENDING KYC)
  const orgA = await upsertOrganizer({
    ownerId: orgAUser.id,
    name: "Nusantara Live Productions",
    slug: "nusantara-live",
    subscriptionTier: "PRO",
    commissionRate: "2.00",
    kycStatus: "APPROVED",
    bankName: "Bank Central Asia (BCA)",
    accountNumber: "5410987654",
    accountHolder: "PT Nusantara Live Productions",
  });

  const orgB = await upsertOrganizer({
    ownerId: orgBUser.id,
    name: "Karya Forum Indonesia",
    slug: "karya-forum",
    subscriptionTier: "STARTER",
    commissionRate: "5.00",
    kycStatus: "APPROVED",
    bankName: "Bank Mandiri",
    accountNumber: "1300012345678",
    accountHolder: "PT Karya Forum Indonesia",
  });

  const orgPending = await upsertOrganizer({
    ownerId: orgPendingUser.id,
    name: "Kolektif Ruang Baru",
    slug: "kolektif-ruang",
    subscriptionTier: "STARTER",
    commissionRate: "5.00",
    kycStatus: "PENDING",
    bankName: "Bank BNI",
    accountNumber: "0987654321",
    accountHolder: "CV Kolektif Ruang Baru",
  });

  // Ensure subscription rows exist
  const existingSubA = await db
    .select()
    .from(subscriptions)
    .where(eq(subscriptions.organizerId, orgA.id))
    .limit(1);
  if (!existingSubA[0]) {
    const end = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    await db.insert(subscriptions).values([
      {
        organizerId: orgA.id,
        tier: "PRO",
        priceIdr: "299000.00",
        billingCycle: "MONTHLY",
        status: "ACTIVE",
        currentPeriodEnd: end,
        paymentRef: "SUB-PRO-SEED-001",
      },
      {
        organizerId: orgB.id,
        tier: "STARTER",
        priceIdr: "0.00",
        billingCycle: "MONTHLY",
        status: "ACTIVE",
        currentPeriodEnd: end,
        paymentRef: "SUB-STARTER-SEED-002",
      },
      {
        organizerId: orgPending.id,
        tier: "STARTER",
        priceIdr: "0.00",
        billingCycle: "MONTHLY",
        status: "ACTIVE",
        currentPeriodEnd: end,
        paymentRef: "SUB-STARTER-SEED-003",
      },
    ]);
  }

  // Helper to seed an event idempotently
  async function ensureEvent(data: typeof events.$inferInsert) {
    const existing = await db
      .select()
      .from(events)
      .where(eq(events.slug, data.slug))
      .limit(1);
    if (existing[0]) return existing[0];
    const [created] = await db.insert(events).values(data).returning();
    if (!created) throw new Error(`Failed to create event ${data.slug}`);
    return created;
  }

  const inDays = (d: number) => new Date(Date.now() + d * 24 * 60 * 60 * 1000);

  // EVENT 1 (Org A): GRID Seating - Nusantara Philharmonic Night
  const eventGrid = await ensureEvent({
    organizerId: orgA.id,
    title: "Nusantara Philharmonic Night",
    slug: "nusantara-philharmonic",
    category: "Concerts & Music",
    description:
      "Konser orkestra simfoni penuh dengan aransemen karya klasik Nusantara dan komposer modern di Aula Simfonia Jakarta. Pilih kursi bernomor Anda langsung di denah aula.",
    venueName: "Aula Simfonia Jakarta",
    venueAddress: "Jl. Industri Blok B14 Kav. 1, Kemayoran, Jakarta Pusat",
    venueLat: "-6.1536000",
    venueLng: "106.8547000",
    city: "Jakarta",
    coverImageUrl: "/posters/symphony.svg",
    eventType: "OFFLINE",
    startAt: inDays(21),
    endAt: inDays(21.2),
    seatingMode: "GRID",
    visibility: "PUBLIC",
    seatLockMinutes: 10,
    refundPolicyJson: {
      allowed: true,
      deadlineHoursBeforeEvent: 48,
      maxRefundPercent: 100,
      notes: "Pengajuan refund maksimal 48 jam sebelum konser dimulai.",
    },
    status: "PUBLISHED",
  });

  // EVENT 2 (Org A): HYBRID Seating - Senja Sound Festival 2027
  const eventHybrid = await ensureEvent({
    organizerId: orgA.id,
    title: "Senja Sound Festival 2027",
    slug: "senja-sound-festival",
    category: "Concerts & Music",
    description:
      "Festival musik luar ruang dua panggung yang menggabungkan area Festival Standing di depan panggung utama dan VIP Tribune bernomor di sisi kiri-kanan arena.",
    venueName: "Eldorado Dome & Park",
    venueAddress: "Jl. Dr. Setiabudi No. 438, Isola, Sukasari, Bandung",
    venueLat: "-6.8467000",
    venueLng: "107.5944000",
    city: "Bandung",
    coverImageUrl: "/posters/festival.svg",
    eventType: "OFFLINE",
    startAt: inDays(35),
    endAt: inDays(35.4),
    seatingMode: "HYBRID",
    visibility: "PUBLIC",
    seatLockMinutes: 10,
    refundPolicyJson: {
      allowed: true,
      deadlineHoursBeforeEvent: 72,
      maxRefundPercent: 100,
      notes: "Refund diperbolehkan hingga H-3 acara.",
    },
    status: "PUBLISHED",
  });

  // EVENT 3 (Org B): General Admission (NONE) - Archipelago Systems Conf
  const eventGA = await ensureEvent({
    organizerId: orgB.id,
    title: "Archipelago Systems Conference",
    slug: "archipelago-systems-conf",
    category: "Seminars & Tech",
    description:
      "Konferensi rekayasa sistem terdistribusi, PostgreSQL berskala besar, dan arsitektur aplikasi web modern bersama praktisi industri Indonesia.",
    venueName: "Jogja Expo Center Hall B",
    venueAddress: "Jl. Raya Janti, Banguntapan, Bantul, DI Yogyakarta",
    venueLat: "-7.7986000",
    venueLng: "110.4023000",
    city: "Yogyakarta",
    coverImageUrl: "/posters/summit.svg",
    eventType: "HYBRID",
    startAt: inDays(14),
    endAt: inDays(15),
    seatingMode: "NONE",
    visibility: "PUBLIC",
    seatLockMinutes: 10,
    refundPolicyJson: {
      allowed: true,
      deadlineHoursBeforeEvent: 24,
      maxRefundPercent: 100,
      notes: "Refund penuh hingga 24 jam sebelum sesi pembuka.",
    },
    status: "PUBLISHED",
  });

  // EVENT 4 (Org A): 2D Interactive CANVAS - Karya Desain Expo & Forum
  const eventCanvas = await ensureEvent({
    organizerId: orgA.id,
    title: "Karya Desain Expo & Forum",
    slug: "karya-desain-expo",
    category: "Workshops & Art",
    description:
      "Pameran tipografi, desain produk fisik, dan forum studio independen dengan tata letak zona interaktif 2D di Grand City Convention Surabaya.",
    venueName: "Grand City Convention Hall",
    venueAddress: "Jl. Walikota Mustajab No. 1, Ketabang, Genteng, Surabaya",
    venueLat: "-7.2618000",
    venueLng: "112.7510000",
    city: "Surabaya",
    coverImageUrl: "/posters/expo.svg",
    eventType: "OFFLINE",
    startAt: inDays(45),
    endAt: inDays(46),
    seatingMode: "CANVAS",
    visibility: "PUBLIC",
    seatLockMinutes: 10,
    refundPolicyJson: {
      allowed: false,
      notes: "Tiket pameran tidak dapat di-refund, tetapi dapat dipindahtangankan.",
    },
    status: "PUBLISHED",
  });

  // 3. Seed Ticket Tiers & Seats for Event 1 (GRID)
  const existingGridTiers = await db
    .select()
    .from(ticketTiers)
    .where(eq(ticketTiers.eventId, eventGrid.id));

  let gridVipTier = existingGridTiers.find((t) => t.name === "VIP Orchestra");
  let gridRegTier = existingGridTiers.find((t) => t.name === "Balcony Regular");

  if (!gridVipTier || !gridRegTier) {
    const inserted = await db
      .insert(ticketTiers)
      .values([
        {
          eventId: eventGrid.id,
          name: "VIP Orchestra",
          colorHex: "#6E1D2B",
          price: "450000.00",
          quota: 20,
          isSeated: true,
        },
        {
          eventId: eventGrid.id,
          name: "Balcony Regular",
          colorHex: "#2E7D5B",
          price: "225000.00",
          quota: 30,
          isSeated: true,
        },
      ])
      .returning();
    gridVipTier = inserted[0]!;
    gridRegTier = inserted[1]!;

    // Seed venue layout & 50 grid seats (Rows A-B VIP 10 cols with center aisle, Rows C-E Regular 10 cols)
    const gridElements: VenueCanvasElement[] = [
      {
        id: "stage-main",
        type: "stage",
        label: "MAIN ORCHESTRA STAGE",
        x: 180,
        y: 32,
        width: 640,
        height: 72,
        color: "#6E1D2B",
      },
      {
        id: "aisle-center",
        type: "aisle",
        label: "Center Aisle",
        x: 478,
        y: 130,
        width: 44,
        height: 360,
        color: "#E4DDD5",
      },
    ];

    await db
      .insert(venueLayouts)
      .values({
        eventId: eventGrid.id,
        canvasWidth: 1000,
        canvasHeight: 540,
        elementsJson: gridElements,
      })
      .onConflictDoNothing();

    const rows = ["A", "B", "C", "D", "E"];
    const seatValues: Array<typeof seats.$inferInsert> = [];
    rows.forEach((rowLabel, rIdx) => {
      const isVip = rIdx < 2;
      for (let col = 1; col <= 10; col++) {
        const aisleOffset = col > 5 ? 56 : 0;
        seatValues.push({
          eventId: eventGrid.id,
          tierId: isVip ? gridVipTier!.id : gridRegTier!.id,
          zoneName: isVip ? "Orchestra Front" : "Balcony Hall",
          rowLabel,
          seatNumber: `${rowLabel}${col}`,
          posX: String(160 + (col - 1) * 62 + aisleOffset),
          posY: String(150 + rIdx * 66),
          isAccessible: rIdx === 4 && (col === 1 || col === 10),
          status: "AVAILABLE",
        });
      }
    });
    await db.insert(seats).values(seatValues);
  }

  // 4. Seed Tiers, Venue & Seats for Event 2 (HYBRID)
  const existingHybridTiers = await db
    .select()
    .from(ticketTiers)
    .where(eq(ticketTiers.eventId, eventHybrid.id));

  if (existingHybridTiers.length === 0) {
    const [pitTier, tribuneTier] = await db
      .insert(ticketTiers)
      .values([
        {
          eventId: eventHybrid.id,
          name: "Festival Standing Pit",
          colorHex: "#E8B13C",
          price: "320000.00",
          quota: 150,
          isSeated: false,
        },
        {
          eventId: eventHybrid.id,
          name: "VIP Seated Tribune",
          colorHex: "#6E1D2B",
          price: "650000.00",
          quota: 16,
          isSeated: true,
        },
      ])
      .returning();

    const hybridElements: VenueCanvasElement[] = [
      {
        id: "hybrid-stage",
        type: "stage",
        label: "SENJA MAIN STAGE",
        x: 240,
        y: 30,
        width: 520,
        height: 76,
        color: "#52131E",
      },
      {
        id: "standing-pit",
        type: "zone_polygon",
        label: "Festival Standing Pit",
        x: 260,
        y: 135,
        points: [
          { x: 260, y: 135 },
          { x: 740, y: 135 },
          { x: 710, y: 315 },
          { x: 290, y: 315 },
        ],
        color: "#E8B13C",
        tierId: pitTier!.id,
        capacity: 150,
      },
      {
        id: "foh-booth",
        type: "foh",
        label: "FOH Audio & Lighting",
        x: 420,
        y: 340,
        width: 160,
        height: 52,
        color: "#665A5C",
      },
    ];

    await db
      .insert(venueLayouts)
      .values({
        eventId: eventHybrid.id,
        canvasWidth: 1000,
        canvasHeight: 560,
        elementsJson: hybridElements,
      })
      .onConflictDoNothing();

    const hybridSeats: Array<typeof seats.$inferInsert> = [];
    ["T1", "T2"].forEach((rowLabel, rIdx) => {
      for (let col = 1; col <= 8; col++) {
        hybridSeats.push({
          eventId: eventHybrid.id,
          tierId: tribuneTier!.id,
          zoneName: "VIP Tribune",
          rowLabel,
          seatNumber: `${rowLabel}-${col}`,
          posX: String(220 + (col - 1) * 74),
          posY: String(430 + rIdx * 58),
          isAccessible: false,
          status: "AVAILABLE",
        });
      }
    });
    await db.insert(seats).values(hybridSeats);
  }

  // 5. Seed Tiers for Event 3 (GA - Org B) including 1 SOLD OUT tier for Waitlist testing!
  const existingGaTiers = await db
    .select()
    .from(ticketTiers)
    .where(eq(ticketTiers.eventId, eventGA.id));

  if (existingGaTiers.length === 0) {
    await db.insert(ticketTiers).values([
      {
        eventId: eventGA.id,
        name: "Early Bird Pass",
        colorHex: "#E8B13C",
        price: "150000.00",
        quota: 2,
        soldCount: 2, // Sold out so Waitlist flow can be tested immediately
        isSeated: false,
      },
      {
        eventId: eventGA.id,
        name: "Regular Conference Pass",
        colorHex: "#6E1D2B",
        price: "275000.00",
        quota: 120,
        soldCount: 14,
        isSeated: false,
      },
      {
        eventId: eventGA.id,
        name: "Community Free Livestream",
        colorHex: "#2E7D5B",
        price: "0.00",
        quota: 500,
        soldCount: 28,
        isSeated: false,
      },
    ]);
  }

  // 6. Seed Tiers & 2D Polygon Layout for Event 4 (CANVAS)
  const existingCanvasTiers = await db
    .select()
    .from(ticketTiers)
    .where(eq(ticketTiers.eventId, eventCanvas.id));

  if (existingCanvasTiers.length === 0) {
    const [zoneA, zoneB] = await db
      .insert(ticketTiers)
      .values([
        {
          eventId: eventCanvas.id,
          name: "Forum Stage Zone A",
          colorHex: "#6E1D2B",
          price: "180000.00",
          quota: 80,
          isSeated: false,
        },
        {
          eventId: eventCanvas.id,
          name: "Exhibition Gallery Zone B",
          colorHex: "#2E7D5B",
          price: "95000.00",
          quota: 200,
          isSeated: false,
        },
      ])
      .returning();

    const canvasElements: VenueCanvasElement[] = [
      {
        id: "expo-stage",
        type: "stage",
        label: "FORUM STAGE",
        x: 100,
        y: 40,
        width: 340,
        height: 68,
        color: "#52131E",
      },
      {
        id: "expo-zone-a",
        type: "zone_polygon",
        label: "Forum Stage Zone A",
        x: 100,
        y: 140,
        points: [
          { x: 100, y: 140 },
          { x: 440, y: 140 },
          { x: 440, y: 420 },
          { x: 100, y: 420 },
        ],
        color: "#6E1D2B",
        tierId: zoneA!.id,
        capacity: 80,
      },
      {
        id: "expo-zone-b",
        type: "zone_polygon",
        label: "Exhibition Gallery Zone B",
        x: 500,
        y: 80,
        points: [
          { x: 500, y: 80 },
          { x: 900, y: 80 },
          { x: 900, y: 420 },
          { x: 500, y: 420 },
        ],
        color: "#2E7D5B",
        tierId: zoneB!.id,
        capacity: 200,
      },
      {
        id: "expo-facility",
        type: "facility",
        label: "Registration & Cafe Lounge",
        x: 280,
        y: 455,
        width: 440,
        height: 58,
        color: "#665A5C",
      },
    ];

    await db
      .insert(venueLayouts)
      .values({
        eventId: eventCanvas.id,
        canvasWidth: 1000,
        canvasHeight: 540,
        elementsJson: canvasElements,
      })
      .onConflictDoNothing();
  }

  // 7. Seed Custom Event Pages (Page Builder JSON)
  const defaultGridBlocks: PageBlock[] = [
    {
      id: "blk-hero",
      type: "hero",
      data: {
        headline: "Nusantara Philharmonic Night",
        subheadline:
          "Malam simfoni penuh karya komponis Indonesia bersama 75 musisi orkestra di Aula Simfonia Jakarta.",
        ctaLabel: "Pilih Kursi Sekarang",
      },
    },
    {
      id: "blk-countdown",
      type: "countdown",
      data: {
        label: "Menuju Pembukaan Pintu Aula",
      },
    },
    {
      id: "blk-lineup",
      type: "lineup",
      data: {
        title: "Konduktor & Solois Tamu",
        items: [
          { name: "Maestro Adi Nugroho", role: "Principal Conductor" },
          { name: "Clarissa Wijaya", role: "Soloist Biola" },
          { name: "Bagas Pramudya", role: "Soloist Piano" },
        ],
      },
    },
    {
      id: "blk-seating",
      type: "seating_embed",
      data: {
        title: "Denah Kursi Aula Simfonia",
      },
    },
    {
      id: "blk-rundown",
      type: "rundown",
      data: {
        title: "Susunan Acara",
        items: [
          { time: "18:00 WIB", title: "Open Gate & Penukaran Gelang", detail: "Lobby Utama" },
          { time: "19:30 WIB", title: "Babak I: Overture Nusantara", detail: "Main Hall" },
          { time: "21:15 WIB", title: "Babak II: Finale & Encore", detail: "Main Hall" },
        ],
      },
    },
    {
      id: "blk-location",
      type: "location",
      data: {
        venue: "Aula Simfonia Jakarta",
        address: "Jl. Industri Blok B14 Kav. 1, Kemayoran, Jakarta Pusat",
      },
    },
    {
      id: "blk-faq",
      type: "faq",
      data: {
        title: "Informasi Kehadiran",
        items: [
          {
            question: "Apakah tiket bisa di-refund jika berhalangan hadir?",
            answer:
              "Ya, refund dapat diajukan lewat menu My Tickets maksimal 48 jam sebelum konser dimulai.",
          },
          {
            question: "Apakah pintu ditutup saat konser berlangsung?",
            answer:
              "Pintu aula ditutup 5 menit sebelum babak pertama dimulai. Peserta terlambat masuk saat jeda antar babak.",
          },
        ],
      },
    },
  ];

  await db
    .insert(eventPages)
    .values([
      {
        eventId: eventGrid.id,
        blocksJson: defaultGridBlocks,
        themeConfigJson: {
          primaryColor: "#6E1D2B",
          accentColor: "#E8B13C",
          canvasColor: "#F4F1EC",
          showPinstripe: true,
        },
        seoMetaJson: {
          title: "Nusantara Philharmonic Night | Ticketiki",
          description: "Pesan kursi bernomor untuk Nusantara Philharmonic Night di Aula Simfonia Jakarta.",
        },
        isPublished: true,
      },
      {
        eventId: eventHybrid.id,
        blocksJson: [
          {
            id: "hyb-hero",
            type: "hero",
            data: {
              headline: "Senja Sound Festival 2027",
              subheadline: "Dua panggung, area standing pit luas, dan tribun VIP bernomor di Bandung.",
              ctaLabel: "Pesan Tiket Festival",
            },
          },
          {
            id: "hyb-seating",
            type: "seating_embed",
            data: { title: "Peta Arena Hybrid" },
          },
          {
            id: "hyb-location",
            type: "location",
            data: {
              venue: "Eldorado Dome & Park",
              address: "Jl. Dr. Setiabudi No. 438, Bandung",
            },
          },
        ],
        themeConfigJson: { primaryColor: "#52131E", accentColor: "#E8B13C", showPinstripe: true },
        seoMetaJson: { title: "Senja Sound Festival 2027" },
        isPublished: true,
      },
      {
        eventId: eventGA.id,
        blocksJson: [
          {
            id: "ga-hero",
            type: "hero",
            data: {
              headline: "Archipelago Systems Conference",
              subheadline: "Dua hari diskusi teknis seputar arsitektur distributed systems dan PostgreSQL.",
              ctaLabel: "Pilih Kategori Tiket",
            },
          },
          {
            id: "ga-pricing",
            type: "pricing",
            data: { title: "Kategori Tiket Konferensi" },
          },
        ],
        themeConfigJson: { primaryColor: "#6E1D2B", accentColor: "#E8B13C", showPinstripe: true },
        seoMetaJson: { title: "Archipelago Systems Conference" },
        isPublished: true,
      },
      {
        eventId: eventCanvas.id,
        blocksJson: [
          {
            id: "cv-hero",
            type: "hero",
            data: {
              headline: "Karya Desain Expo & Forum",
              subheadline: "Pilih zona pameran dan forum langsung di peta 2D interaktif.",
              ctaLabel: "Lihat Peta Zona",
            },
          },
          {
            id: "cv-seating",
            type: "seating_embed",
            data: { title: "Peta Zona 2D Interaktif" },
          },
        ],
        themeConfigJson: { primaryColor: "#6E1D2B", accentColor: "#E8B13C", showPinstripe: true },
        seoMetaJson: { title: "Karya Desain Expo & Forum" },
        isPublished: true,
      },
    ])
    .onConflictDoNothing();

  // 8. Seed Multi-Tenant Domains (Subdomain + Custom Domain)
  await db
    .insert(domains)
    .values([
      {
        organizerId: orgA.id,
        eventId: eventGrid.id,
        hostname: "philharmonic.localhost",
        isCustom: false,
        dnsVerified: true,
        sslStatus: "ACTIVE",
      },
      {
        organizerId: orgA.id,
        eventId: eventHybrid.id,
        hostname: "senjasound.id",
        isCustom: true,
        dnsVerified: true,
        verificationToken: "ticketiki-verify-senjasound-2027",
        sslStatus: "ACTIVE",
      },
      {
        organizerId: orgB.id,
        eventId: eventGA.id,
        hostname: "archipelago.localhost",
        isCustom: false,
        dnsVerified: true,
        sslStatus: "ACTIVE",
      },
    ])
    .onConflictDoNothing();

  // 9. Seed Event Staff (3 Sub-Roles on Event 1)
  await db
    .insert(eventStaff)
    .values([
      {
        eventId: eventGrid.id,
        userId: scannerUser.id,
        roleName: "GATE_SCANNER",
        permissionsJson: STAFF_ROLE_PERMISSIONS.GATE_SCANNER,
        assignedGate: "Gate Utara A",
        isActive: true,
        createdBy: orgAUser.id,
      },
      {
        eventId: eventGrid.id,
        userId: boxOfficeUser.id,
        roleName: "BOX_OFFICE",
        permissionsJson: STAFF_ROLE_PERMISSIONS.BOX_OFFICE,
        assignedGate: "Box Office Utama",
        isActive: true,
        createdBy: orgAUser.id,
      },
      {
        eventId: eventGrid.id,
        userId: opsUser.id,
        roleName: "OPS_MANAGER",
        permissionsJson: STAFF_ROLE_PERMISSIONS.OPS_MANAGER,
        assignedGate: "Control Room",
        isActive: true,
        createdBy: orgAUser.id,
      },
    ])
    .onConflictDoNothing();

  // 10. Seed Promo Codes (1 Active, 1 Expired for QA testing)
  await db
    .insert(promoCodes)
    .values([
      {
        eventId: eventGrid.id,
        code: "SIMFONI20",
        discountType: "PERCENTAGE",
        discountValue: "20.00",
        maxUses: 50,
        maxUsesPerUser: 2,
        validUntil: inDays(20),
      },
      {
        eventId: eventGrid.id,
        code: "EXPIRED50",
        discountType: "FIXED",
        discountValue: "50000.00",
        maxUses: 10,
        maxUsesPerUser: 1,
        validUntil: new Date(Date.now() - 24 * 60 * 60 * 1000),
      },
      {
        eventId: eventGA.id,
        code: "DEV50K",
        discountType: "FIXED",
        discountValue: "50000.00",
        maxUses: 100,
        maxUsesPerUser: 1,
        validUntil: inDays(14),
      },
    ])
    .onConflictDoNothing();

  // 11. Seed 1 Sample Paid Order + Valid Signed QR Ticket for Attendee on Event 1 (Seat A1)
  const existingOrders = await db
    .select()
    .from(orders)
    .where(eq(orders.eventId, eventGrid.id))
    .limit(1);

  if (!existingOrders[0]) {
    const [seatA1] = await db
      .select()
      .from(seats)
      .where(eq(seats.eventId, eventGrid.id))
      .limit(1);

    if (seatA1 && gridVipTier) {
      const [seededOrder] = await db
        .insert(orders)
        .values({
          userId: attendeeUser.id,
          eventId: eventGrid.id,
          subtotal: "450000.00",
          discountAmount: "0.00",
          platformFee: "9000.00",
          totalAmount: "459000.00",
          paymentStatus: "PAID",
          paymentRef: "PAY-SANDBOX-SEED-001",
          paymentProvider: "sandbox",
          buyerName: attendeeUser.name,
          buyerEmail: attendeeUser.email,
          buyerPhone: attendeeUser.phone,
          expiresAt: new Date(Date.now() + 600_000),
          paidAt: new Date(),
        })
        .returning();

      if (seededOrder) {
        const [seededItem] = await db
          .insert(orderItems)
          .values({
            orderId: seededOrder.id,
            tierId: gridVipTier.id,
            seatId: seatA1.id,
            quantity: 1,
            unitPrice: "450000.00",
            netUnitPrice: "450000.00",
            attendeeName: attendeeUser.name,
            attendeeEmail: attendeeUser.email,
          })
          .returning();

        await db
          .update(seats)
          .set({ status: "SOLD", lockedByOrderId: seededOrder.id })
          .where(eq(seats.id, seatA1.id));

        await db
          .update(ticketTiers)
          .set({ soldCount: 1 })
          .where(eq(ticketTiers.id, gridVipTier.id));

        const ticketId = "11111111-1111-4111-8111-111111111111";
        const qrPayload = signTicketQr(ticketId, eventGrid.id);
        await db.insert(tickets).values({
          id: ticketId,
          orderId: seededOrder.id,
          orderItemId: seededItem?.id ?? null,
          eventId: eventGrid.id,
          tierId: gridVipTier.id,
          seatId: seatA1.id,
          attendeeName: attendeeUser.name,
          attendeeEmail: attendeeUser.email,
          qrPayload,
          qrTokenHash: hashQrPayload(qrPayload),
          status: "VALID",
        });

        await db.insert(auditLogs).values({
          organizerId: orgA.id,
          eventId: eventGrid.id,
          actorId: adminUser.id,
          action: "SEED_INITIALIZED",
          entityType: "order",
          entityId: seededOrder.id,
          metadataJson: { note: "Initial demo order & signed QR ticket seeded" },
        });
      }
    }
  }

  console.log("Seed complete!");
  console.log("Demo accounts:");
  console.log("  Super Admin : admin@ticketiki.com / Admin123!");
  console.log("  Organizer A : organizer-a@ticketiki.com / Organizer123! (PRO, APPROVED)");
  console.log("  Organizer B : organizer-b@ticketiki.com / Organizer123! (STARTER, APPROVED)");
  console.log("  Organizer C : organizer-pending@ticketiki.com / Organizer123! (STARTER, PENDING KYC)");
  console.log("  Gate Scanner: scanner@ticketiki.com / Staff123!");
  console.log("  Box Office  : boxoffice@ticketiki.com / Staff123!");
  console.log("  Ops Manager : ops@ticketiki.com / Staff123!");
  console.log("  Attendee    : attendee@ticketiki.com / Attendee123!");
  process.exit(0);
}

main().catch((err) => {
  console.error("Seed error:", err);
  process.exit(1);
});
