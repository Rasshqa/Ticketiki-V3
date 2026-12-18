import "./load-env";

import { eq } from "drizzle-orm";
import { db } from "./index";
import {
  domains,
  eventPages,
  events,
  organizers,
  promoCodes,
  seats,
  ticketTiers,
  venueLayouts,
  type PageBlock,
  type VenueCanvasElement,
} from "./schema";

interface DummyEventSpec {
  organizerSlug: "nusantara-live" | "karya-forum";
  title: string;
  slug: string;
  category: "Concerts & Music" | "Seminars & Tech" | "Workshops & Art";
  description: string;
  venueName: string;
  venueAddress: string;
  venueLat: string;
  venueLng: string;
  city: string;
  coverImageUrl: string;
  eventType: "OFFLINE" | "ONLINE" | "HYBRID";
  seatingMode: "NONE" | "GRID" | "CANVAS" | "HYBRID";
  daysFromNow: number;
  durationHours: number;
  refundAllowed: boolean;
  tiers: Array<{
    name: string;
    colorHex: string;
    price: string;
    quota: number;
    soldCount?: number;
    isSeated: boolean;
    saleStartOffsetDays?: number;
    saleEndOffsetDays?: number;
  }>;
  promo?: {
    code: string;
    discountType: "PERCENTAGE" | "FIXED";
    discountValue: string;
    maxUses: number;
  };
  lineup: Array<{ name: string; role: string }>;
}

const DUMMY_EVENTS: DummyEventSpec[] = [
  {
    organizerSlug: "nusantara-live",
    title: "Jakarta Midnight Jazz Collective",
    slug: "jakarta-midnight-jazz",
    category: "Concerts & Music",
    description:
      "Pertunjukan kuartet jazz dan ansambel tiup intim dengan tata suara akustik hangat di jantung Jakarta Selatan. Tersedia kursi meja VIP dan balkon bernomor.",
    venueName: "Balai Sarbini Jakarta",
    venueAddress: "Jl. Jend. Sudirman Kav. 50, Karet Semanggi, Jakarta Selatan",
    venueLat: "-6.2202000",
    venueLng: "106.8145000",
    city: "Jakarta",
    coverImageUrl: "/posters/jazz.svg",
    eventType: "OFFLINE",
    seatingMode: "GRID",
    daysFromNow: 10,
    durationHours: 4,
    refundAllowed: true,
    tiers: [
      {
        name: "Front Table VIP",
        colorHex: "#6E1D2B",
        price: "550000.00",
        quota: 16,
        soldCount: 4,
        isSeated: true,
        saleStartOffsetDays: -5,
        saleEndOffsetDays: 9,
      },
      {
        name: "Hall Seated Regular",
        colorHex: "#2E7D5B",
        price: "285000.00",
        quota: 24,
        soldCount: 7,
        isSeated: true,
        saleStartOffsetDays: -5,
        saleEndOffsetDays: 10,
      },
    ],
    promo: {
      code: "JAZZ15",
      discountType: "PERCENTAGE",
      discountValue: "15.00",
      maxUses: 40,
    },
    lineup: [
      { name: "Darmawan Quartet", role: "Headliner Brass & Piano" },
      { name: "Salsa Nadhira", role: "Vocalist" },
    ],
  },
  {
    organizerSlug: "nusantara-live",
    title: "Bali Sunset Indie Fest 2027",
    slug: "bali-sunset-indie-fest",
    category: "Concerts & Music",
    description:
      "Festival musik independen tepi pantai dua hari di Nusa Dua dengan panggung utama standing pit dan tribun sunset bernomor.",
    venueName: "Peninsula Island Nusa Dua",
    venueAddress: "Kawasan ITDC Nusa Dua, Benoa, Kuta Selatan, Badung, Bali",
    venueLat: "-8.8035000",
    venueLng: "115.2367000",
    city: "Denpasar",
    coverImageUrl: "/posters/festival.svg",
    eventType: "OFFLINE",
    seatingMode: "HYBRID",
    daysFromNow: 28,
    durationHours: 32,
    refundAllowed: true,
    tiers: [
      {
        name: "Beach Standing Pit",
        colorHex: "#E8B13C",
        price: "375000.00",
        quota: 250,
        soldCount: 62,
        isSeated: false,
        saleStartOffsetDays: -3,
        saleEndOffsetDays: 27,
      },
      {
        name: "Sunset Deck Seated",
        colorHex: "#6E1D2B",
        price: "720000.00",
        quota: 16,
        soldCount: 3,
        isSeated: true,
        saleStartOffsetDays: -3,
        saleEndOffsetDays: 27,
      },
    ],
    promo: {
      code: "BALI50K",
      discountType: "FIXED",
      discountValue: "50000.00",
      maxUses: 100,
    },
    lineup: [
      { name: "Ombak Timur", role: "Indie Folk" },
      { name: "Kala Senja", role: "Dream Pop" },
      { name: "Rimba Elektrik", role: "Synthwave" },
    ],
  },
  {
    organizerSlug: "karya-forum",
    title: "Indonesia Cloud & Postgres Summit",
    slug: "indonesia-cloud-postgres-summit",
    category: "Seminars & Tech",
    description:
      "Konferensi dua hari bagi backend engineer, DBA, dan arsitek sistem membahas PostgreSQL modern, multi-tenant SaaS, dan observabilitas produksi.",
    venueName: "Jakarta Convention Center (JCC)",
    venueAddress: "Jl. Gatot Subroto, Gelora, Tanah Abang, Jakarta Pusat",
    venueLat: "-6.2146000",
    venueLng: "106.8074000",
    city: "Jakarta",
    coverImageUrl: "/posters/conference.svg",
    eventType: "HYBRID",
    seatingMode: "NONE",
    daysFromNow: 18,
    durationHours: 30,
    refundAllowed: true,
    tiers: [
      {
        name: "Early Bird Engineer",
        colorHex: "#E8B13C",
        price: "250000.00",
        quota: 50,
        soldCount: 50,
        isSeated: false,
        saleStartOffsetDays: -15,
        saleEndOffsetDays: -1,
      },
      {
        name: "Regular 2-Day Pass",
        colorHex: "#6E1D2B",
        price: "425000.00",
        quota: 200,
        soldCount: 48,
        isSeated: false,
        saleStartOffsetDays: -1,
        saleEndOffsetDays: 17,
      },
      {
        name: "Online Stream Access",
        colorHex: "#2E7D5B",
        price: "75000.00",
        quota: 500,
        soldCount: 95,
        isSeated: false,
      },
    ],
    promo: {
      code: "PGSQL20",
      discountType: "PERCENTAGE",
      discountValue: "20.00",
      maxUses: 80,
    },
    lineup: [
      { name: "Hendra Wijaya", role: "Principal Database Architect" },
      { name: "Tania Lestari", role: "Staff Infrastructure Engineer" },
    ],
  },
  {
    organizerSlug: "nusantara-live",
    title: "Lakon Samudra: Teater Musikal Kontemporer",
    slug: "lakon-samudra-teater",
    category: "Workshops & Art",
    description:
      "Pementasan teater musikal berlatar jalur rempah Nusantara dengan iringan gamelan orkestra dan tata panggung tiga dimensi.",
    venueName: "Teater Jakarta Taman Ismail Marzuki",
    venueAddress: "Jl. Cikini Raya No. 73, Menteng, Jakarta Pusat",
    venueLat: "-6.1901000",
    venueLng: "106.8395000",
    city: "Jakarta",
    coverImageUrl: "/posters/theater.svg",
    eventType: "OFFLINE",
    seatingMode: "GRID",
    daysFromNow: 24,
    durationHours: 3,
    refundAllowed: true,
    tiers: [
      {
        name: "Diamond Orchestra",
        colorHex: "#6E1D2B",
        price: "480000.00",
        quota: 16,
        soldCount: 5,
        isSeated: true,
      },
      {
        name: "Silver Mezzanine",
        colorHex: "#2E7D5B",
        price: "240000.00",
        quota: 24,
        soldCount: 9,
        isSeated: true,
      },
    ],
    lineup: [
      { name: "Sanggar Pesisir", role: "Ensemble Produksi" },
      { name: "Reza Mahesa", role: "Sutradara" },
    ],
  },
  {
    organizerSlug: "karya-forum",
    title: "Bandung Type & Brand Craft Workshop",
    slug: "bandung-type-brand-workshop",
    category: "Workshops & Art",
    description:
      "Kelas praktik intensif satu hari mengenai perancangan sistem identitas visual, tipografi editorial, dan grid desain cetak bersama praktisi studio Bandung.",
    venueName: "Bandung Creative Hub",
    venueAddress: "Jl. Laswi No. 7, Kacapiring, Batununggal, Bandung",
    venueLat: "-6.9188000",
    venueLng: "107.6305000",
    city: "Bandung",
    coverImageUrl: "/posters/workshop.svg",
    eventType: "OFFLINE",
    seatingMode: "NONE",
    daysFromNow: 12,
    durationHours: 7,
    refundAllowed: true,
    tiers: [
      {
        name: "Workshop Seat + Starter Kit",
        colorHex: "#6E1D2B",
        price: "320000.00",
        quota: 40,
        soldCount: 19,
        isSeated: false,
        saleStartOffsetDays: -4,
        saleEndOffsetDays: 11,
      },
      {
        name: "Student Pass",
        colorHex: "#2E7D5B",
        price: "175000.00",
        quota: 20,
        soldCount: 12,
        isSeated: false,
      },
    ],
    lineup: [
      { name: "Nila Anggraeni", role: "Type Designer" },
      { name: "Fajar Kurnia", role: "Brand Director" },
    ],
  },
  {
    organizerSlug: "nusantara-live",
    title: "Surabaya Digital Art & Light Expo",
    slug: "surabaya-digital-art-expo",
    category: "Workshops & Art",
    description:
      "Pameran instalasi seni proyeksi interaktif dan forum kurator seni media baru dengan zona eksplorasi 2D yang dapat dipilih per sesi.",
    venueName: "Tunjungan Convention Hall",
    venueAddress: "Jl. Basuki Rahmat No. 8-12, Kedungdoro, Tegalsari, Surabaya",
    venueLat: "-7.2624000",
    venueLng: "112.7392000",
    city: "Surabaya",
    coverImageUrl: "/posters/expo.svg",
    eventType: "OFFLINE",
    seatingMode: "CANVAS",
    daysFromNow: 31,
    durationHours: 54,
    refundAllowed: false,
    tiers: [
      {
        name: "Immersive Dome Zone",
        colorHex: "#6E1D2B",
        price: "165000.00",
        quota: 120,
        soldCount: 34,
        isSeated: false,
      },
      {
        name: "Interactive Gallery Zone",
        colorHex: "#2E7D5B",
        price: "95000.00",
        quota: 200,
        soldCount: 51,
        isSeated: false,
      },
    ],
    lineup: [
      { name: "Kolektif Cahaya", role: "Visual Installation" },
      { name: "Mira Susanto", role: "Kurator Media" },
    ],
  },
  {
    organizerSlug: "karya-forum",
    title: "AI Engineering & Agentic Systems Online Forum",
    slug: "ai-engineering-agentic-forum",
    category: "Seminars & Tech",
    description:
      "Forum daring langsung membahas evaluasi LLM, arsitektur tool-calling agent, keamanan prompt, dan implementasi RAG di skala produksi.",
    venueName: "Ticketiki Virtual Stage",
    venueAddress: "Live Interactive Webinar & Q&A Room (Online)",
    venueLat: "-6.2088000",
    venueLng: "106.8456000",
    city: "Online",
    coverImageUrl: "/posters/summit.svg",
    eventType: "ONLINE",
    seatingMode: "NONE",
    daysFromNow: 7,
    durationHours: 5,
    refundAllowed: true,
    tiers: [
      {
        name: "Free Community Pass",
        colorHex: "#2E7D5B",
        price: "0.00",
        quota: 1000,
        soldCount: 214,
        isSeated: false,
      },
      {
        name: "Pro + Recording & Repo Access",
        colorHex: "#6E1D2B",
        price: "125000.00",
        quota: 300,
        soldCount: 64,
        isSeated: false,
      },
    ],
    lineup: [
      { name: "Dr. Bagus Santoso", role: "Applied AI Researcher" },
      { name: "Putri Ramadhani", role: "Lead ML Engineer" },
    ],
  },
  {
    organizerSlug: "nusantara-live",
    title: "Yogyakarta Folk & Gamelan Fusion Night",
    slug: "yogya-folk-gamelan-fusion",
    category: "Concerts & Music",
    description:
      "Kolaborasi musisi folk akustik dan komposer gamelan modern di pelataran terbuka Yogyakarta dengan zona festival serta tribun duduk.",
    venueName: "Taman Budaya Yogyakarta",
    venueAddress: "Jl. Sriwedani No. 1, Ngupasan, Gondomanan, Yogyakarta",
    venueLat: "-7.8003000",
    venueLng: "110.3676000",
    city: "Yogyakarta",
    coverImageUrl: "/posters/symphony.svg",
    eventType: "OFFLINE",
    seatingMode: "HYBRID",
    daysFromNow: 19,
    durationHours: 4,
    refundAllowed: true,
    tiers: [
      {
        name: "Pelataran Standing",
        colorHex: "#E8B13C",
        price: "145000.00",
        quota: 180,
        soldCount: 44,
        isSeated: false,
      },
      {
        name: "Pendopo VIP Seated",
        colorHex: "#6E1D2B",
        price: "310000.00",
        quota: 16,
        soldCount: 6,
        isSeated: true,
      },
    ],
    lineup: [
      { name: "Laras Mataram", role: "Gamelan Contemporary" },
      { name: "Bumi Teduh", role: "Acoustic Folk" },
    ],
  },
  {
    organizerSlug: "karya-forum",
    title: "Semarang Startup & FinTech Founders Day",
    slug: "semarang-startup-fintech-day",
    category: "Seminars & Tech",
    description:
      "Pertemuan pendiri startup, regulator pembayaran digital, dan investor tahap awal Jawa Tengah dengan sesi pitching dan clinic bisnis.",
    venueName: "Lawang Sewu Heritage Hall",
    venueAddress: "Jl. Pemuda No. 160, Sekayu, Semarang Tengah, Semarang",
    venueLat: "-6.9839000",
    venueLng: "110.4105000",
    city: "Semarang",
    coverImageUrl: "/posters/conference.svg",
    eventType: "OFFLINE",
    seatingMode: "NONE",
    daysFromNow: 26,
    durationHours: 8,
    refundAllowed: true,
    tiers: [
      {
        name: "Founder & Operator Pass",
        colorHex: "#6E1D2B",
        price: "200000.00",
        quota: 150,
        soldCount: 38,
        isSeated: false,
      },
      {
        name: "Presale Wave 2 (Segera Dibuka)",
        colorHex: "#E8B13C",
        price: "260000.00",
        quota: 100,
        soldCount: 0,
        isSeated: false,
        saleStartOffsetDays: 5,
        saleEndOffsetDays: 25,
      },
    ],
    lineup: [
      { name: "Agus Salim", role: "Managing Partner" },
      { name: "Dewi Kartika", role: "Payment Infrastructure Lead" },
    ],
  },
  {
    organizerSlug: "nusantara-live",
    title: "Medan Coffee Roasters & Acoustic Fair",
    slug: "medan-coffee-acoustic-fair",
    category: "Workshops & Art",
    description:
      "Festival kopi Sumatra tiga hari menghadirkan sesi cupping, kompetisi manual brew, pameran roastery lokal, dan panggung akustik sore.",
    venueName: "Santika Premiere Dyandra Convention",
    venueAddress: "Jl. Kapten Maulana Lubis No. 7, Petisah Tengah, Medan",
    venueLat: "3.5881000",
    venueLng: "98.6738000",
    city: "Medan",
    coverImageUrl: "/posters/workshop.svg",
    eventType: "OFFLINE",
    seatingMode: "CANVAS",
    daysFromNow: 33,
    durationHours: 56,
    refundAllowed: true,
    tiers: [
      {
        name: "Tasting Arena Zone",
        colorHex: "#6E1D2B",
        price: "85000.00",
        quota: 300,
        soldCount: 77,
        isSeated: false,
      },
      {
        name: "Roaster Cupping Class",
        colorHex: "#2E7D5B",
        price: "210000.00",
        quota: 60,
        soldCount: 22,
        isSeated: false,
      },
    ],
    lineup: [
      { name: "Gayo Highland Roasters", role: "Cupping Host" },
      { name: "Simalungun Acoustic", role: "Live Music" },
    ],
  },
  {
    organizerSlug: "karya-forum",
    title: "Makassar Maritime & Green Tech Conference",
    slug: "makassar-maritime-greentech",
    category: "Seminars & Tech",
    description:
      "Konferensi inovasi kelautan, energi terbarukan pesisir, dan logistik pelabuhan pintar di Indonesia Timur.",
    venueName: "Claro Makassar Convention Center",
    venueAddress: "Jl. A. P. Pettarani No. 3, Mannuruki, Tamalate, Makassar",
    venueLat: "-5.1642000",
    venueLng: "119.4342000",
    city: "Makassar",
    coverImageUrl: "/posters/summit.svg",
    eventType: "HYBRID",
    seatingMode: "NONE",
    daysFromNow: 40,
    durationHours: 16,
    refundAllowed: true,
    tiers: [
      {
        name: "Delegate Pass",
        colorHex: "#6E1D2B",
        price: "350000.00",
        quota: 180,
        soldCount: 29,
        isSeated: false,
      },
      {
        name: "Academic & Student",
        colorHex: "#2E7D5B",
        price: "120000.00",
        quota: 100,
        soldCount: 41,
        isSeated: false,
      },
    ],
    lineup: [
      { name: "Prof. Andi Mappatoba", role: "Ocean Energy Chair" },
      { name: "Rina Oktaviani", role: "Smart Port Architect" },
    ],
  },
  {
    organizerSlug: "nusantara-live",
    title: "BSD Arena: Symphony of Cinema Live",
    slug: "bsd-symphony-of-cinema",
    category: "Concerts & Music",
    description:
      "Konser orkestra layar lebar membawakan skor musik film klasik dan modern secara sinkron di hall utama ICE BSD City.",
    venueName: "ICE BSD City Hall 5",
    venueAddress: "Jl. BSD Grand Boulevard Raya No. 1, Pagedangan, Tangerang",
    venueLat: "-6.3006000",
    venueLng: "106.6365000",
    city: "Tangerang",
    coverImageUrl: "/posters/symphony.svg",
    eventType: "OFFLINE",
    seatingMode: "GRID",
    daysFromNow: 48,
    durationHours: 3,
    refundAllowed: true,
    tiers: [
      {
        name: "Platinum Center",
        colorHex: "#6E1D2B",
        price: "690000.00",
        quota: 16,
        soldCount: 2,
        isSeated: true,
      },
      {
        name: "Gold Hall",
        colorHex: "#E8B13C",
        price: "420000.00",
        quota: 24,
        soldCount: 6,
        isSeated: true,
      },
    ],
    promo: {
      code: "CINEMA10",
      discountType: "PERCENTAGE",
      discountValue: "10.00",
      maxUses: 60,
    },
    lineup: [
      { name: "Jakarta Film Orchestra", role: "80-Piece Ensemble" },
      { name: "Maestro Kevin Halim", role: "Guest Conductor" },
    ],
  },
];

async function main() {
  console.log("Seeding 12 documentation dummy events (idempotent)...");

  const orgRows = await db.select().from(organizers);
  const orgBySlug = new Map(orgRows.map((o) => [o.slug, o]));
  const orgA = orgBySlug.get("nusantara-live");
  const orgB = orgBySlug.get("karya-forum");
  if (!orgA || !orgB) {
    throw new Error("Base organizers not found. Run `pnpm db:seed` first.");
  }

  let createdCount = 0;
  let skippedCount = 0;

  for (const spec of DUMMY_EVENTS) {
    const existing = await db
      .select({ id: events.id })
      .from(events)
      .where(eq(events.slug, spec.slug))
      .limit(1);

    if (existing[0]) {
      skippedCount += 1;
      continue;
    }

    const org = spec.organizerSlug === "nusantara-live" ? orgA : orgB;
    const startAt = new Date(Date.now() + spec.daysFromNow * 86400_000);
    const endAt = new Date(startAt.getTime() + spec.durationHours * 3600_000);

    const [ev] = await db
      .insert(events)
      .values({
        organizerId: org.id,
        title: spec.title,
        slug: spec.slug,
        category: spec.category,
        description: spec.description,
        venueName: spec.venueName,
        venueAddress: spec.venueAddress,
        venueLat: spec.venueLat,
        venueLng: spec.venueLng,
        city: spec.city,
        coverImageUrl: spec.coverImageUrl,
        eventType: spec.eventType,
        startAt,
        endAt,
        seatingMode: spec.seatingMode,
        visibility: "PUBLIC",
        seatLockMinutes: 10,
        refundPolicyJson: {
          allowed: spec.refundAllowed,
          deadlineHoursBeforeEvent: spec.refundAllowed ? 48 : 0,
          maxRefundPercent: spec.refundAllowed ? 100 : 0,
          notes: spec.refundAllowed
            ? "Pengajuan refund maksimal 48 jam sebelum acara dimulai."
            : "Tiket acara ini tidak dapat di-refund.",
        },
        status: "PUBLISHED",
      })
      .returning();

    if (!ev) continue;

    // Insert Ticket Tiers with realistic saleStartAt / saleEndAt windows
    const insertedTiers = await db
      .insert(ticketTiers)
      .values(
        spec.tiers.map((t) => ({
          eventId: ev.id,
          name: t.name,
          colorHex: t.colorHex,
          price: t.price,
          quota: t.quota,
          soldCount: t.soldCount ?? 0,
          isSeated: t.isSeated,
          saleStartAt:
            t.saleStartOffsetDays !== undefined
              ? new Date(Date.now() + t.saleStartOffsetDays * 86400_000)
              : null,
          saleEndAt:
            t.saleEndOffsetDays !== undefined
              ? new Date(Date.now() + t.saleEndOffsetDays * 86400_000)
              : null,
        }))
      )
      .returning();

    // Generate Venue Layouts & Seats for GRID / HYBRID / CANVAS events
    if (spec.seatingMode === "GRID") {
      const elements: VenueCanvasElement[] = [
        {
          id: "stage-main",
          type: "stage",
          label: "MAIN STAGE",
          x: 200,
          y: 30,
          width: 600,
          height: 70,
          color: "#6E1D2B",
        },
        {
          id: "aisle-center",
          type: "aisle",
          label: "Aisle",
          x: 478,
          y: 128,
          width: 44,
          height: 330,
          color: "#E4DDD5",
        },
      ];
      await db.insert(venueLayouts).values({
        eventId: ev.id,
        canvasWidth: 1000,
        canvasHeight: 500,
        elementsJson: elements,
      });

      const seatRows: Array<typeof seats.$inferInsert> = [];
      const rowLabels = ["A", "B", "C", "D", "E"];
      const tier0 = insertedTiers[0]!;
      const tier1 = insertedTiers[1] ?? tier0;
      rowLabels.forEach((rowLabel, rIdx) => {
        const tier = rIdx < 2 ? tier0 : tier1;
        for (let col = 1; col <= 8; col++) {
          const aisleGap = col > 4 ? 54 : 0;
          seatRows.push({
            eventId: ev.id,
            tierId: tier.id,
            zoneName: rIdx < 2 ? tier0.name : tier1.name,
            rowLabel,
            seatNumber: `${rowLabel}${col}`,
            posX: String(210 + (col - 1) * 66 + aisleGap),
            posY: String(140 + rIdx * 62),
            isAccessible: rIdx === 4 && (col === 1 || col === 8),
            status: "AVAILABLE",
          });
        }
      });
      await db.insert(seats).values(seatRows);
    } else if (spec.seatingMode === "HYBRID") {
      const standingTier = insertedTiers.find((t) => !t.isSeated) ?? insertedTiers[0]!;
      const seatedTier = insertedTiers.find((t) => t.isSeated) ?? insertedTiers[0]!;
      const elements: VenueCanvasElement[] = [
        {
          id: "hyb-stage",
          type: "stage",
          label: "FESTIVAL STAGE",
          x: 240,
          y: 30,
          width: 520,
          height: 70,
          color: "#52131E",
        },
        {
          id: "hyb-pit",
          type: "zone_polygon",
          label: standingTier.name,
          x: 250,
          y: 130,
          points: [
            { x: 250, y: 130 },
            { x: 750, y: 130 },
            { x: 710, y: 310 },
            { x: 290, y: 310 },
          ],
          color: standingTier.colorHex,
          tierId: standingTier.id,
          capacity: standingTier.quota,
        },
      ];
      await db.insert(venueLayouts).values({
        eventId: ev.id,
        canvasWidth: 1000,
        canvasHeight: 540,
        elementsJson: elements,
      });

      const seatRows: Array<typeof seats.$inferInsert> = [];
      ["V1", "V2"].forEach((rowLabel, rIdx) => {
        for (let col = 1; col <= 8; col++) {
          seatRows.push({
            eventId: ev.id,
            tierId: seatedTier.id,
            zoneName: seatedTier.name,
            rowLabel,
            seatNumber: `${rowLabel}-${col}`,
            posX: String(220 + (col - 1) * 72),
            posY: String(380 + rIdx * 60),
            isAccessible: false,
            status: "AVAILABLE",
          });
        }
      });
      await db.insert(seats).values(seatRows);
    } else if (spec.seatingMode === "CANVAS") {
      const t0 = insertedTiers[0]!;
      const t1 = insertedTiers[1] ?? t0;
      const elements: VenueCanvasElement[] = [
        {
          id: "cv-stage",
          type: "stage",
          label: "EXHIBITION MAIN STAGE",
          x: 100,
          y: 36,
          width: 340,
          height: 64,
          color: "#52131E",
        },
        {
          id: "cv-zone-1",
          type: "zone_polygon",
          label: t0.name,
          x: 100,
          y: 130,
          points: [
            { x: 100, y: 130 },
            { x: 440, y: 130 },
            { x: 440, y: 410 },
            { x: 100, y: 410 },
          ],
          color: t0.colorHex,
          tierId: t0.id,
          capacity: t0.quota,
        },
        {
          id: "cv-zone-2",
          type: "zone_polygon",
          label: t1.name,
          x: 500,
          y: 80,
          points: [
            { x: 500, y: 80 },
            { x: 900, y: 80 },
            { x: 900, y: 410 },
            { x: 500, y: 410 },
          ],
          color: t1.colorHex,
          tierId: t1.id,
          capacity: t1.quota,
        },
      ];
      await db.insert(venueLayouts).values({
        eventId: ev.id,
        canvasWidth: 1000,
        canvasHeight: 500,
        elementsJson: elements,
      });
    }

    // Event Page Builder JSON
    const blocks: PageBlock[] = [
      {
        id: "blk-hero",
        type: "hero",
        data: {
          headline: spec.title,
          subheadline: spec.description,
          ctaLabel:
            spec.seatingMode === "NONE" ? "Pilih Tiket" : "Pilih Kursi & Zona",
        },
      },
      {
        id: "blk-countdown",
        type: "countdown",
        data: { label: "Hitung Mundur Menuju Acara" },
      },
      {
        id: "blk-lineup",
        type: "lineup",
        data: {
          title:
            spec.category === "Seminars & Tech"
              ? "Pembicara Utama"
              : "Penampil & Pengisi Acara",
          items: spec.lineup,
        },
      },
      {
        id: "blk-booking",
        type: spec.seatingMode === "NONE" ? "pricing" : "seating_embed",
        data: {
          title:
            spec.seatingMode === "NONE"
              ? "Kategori Tiket & Jadwal Penjualan"
              : "Denah Interaktif & Pemesanan Tiket",
        },
      },
      {
        id: "blk-location",
        type: "location",
        data: { venue: spec.venueName, address: spec.venueAddress },
      },
    ];

    await db.insert(eventPages).values({
      eventId: ev.id,
      blocksJson: blocks,
      themeConfigJson: {
        primaryColor: "#6E1D2B",
        accentColor: "#E8B13C",
        canvasColor: "#F4F1EC",
        showPinstripe: true,
      },
      seoMetaJson: {
        title: `${spec.title} | Ticketiki`,
        description: spec.description.slice(0, 155),
      },
      isPublished: true,
    });

    await db
      .insert(domains)
      .values({
        organizerId: org.id,
        eventId: ev.id,
        hostname: `${spec.slug}.localhost`,
        isCustom: false,
        dnsVerified: true,
        sslStatus: "ACTIVE",
      })
      .onConflictDoNothing();

    if (spec.promo) {
      await db
        .insert(promoCodes)
        .values({
          eventId: ev.id,
          code: spec.promo.code,
          discountType: spec.promo.discountType,
          discountValue: spec.promo.discountValue,
          maxUses: spec.promo.maxUses,
          maxUsesPerUser: 2,
          validUntil: startAt,
        })
        .onConflictDoNothing();
    }

    createdCount += 1;
  }

  console.log(
    `Done! Created ${createdCount} new dummy events (${skippedCount} already existed).`
  );
  process.exit(0);
}

main().catch((err) => {
  console.error("Failed seeding documentation dummy events:", err);
  process.exit(1);
});
