import { z } from "zod";

export const uuidSchema = z.string().uuid("ID tidak valid.");

export const registerSchema = z.object({
  name: z.string().trim().min(2, "Nama minimal 2 karakter.").max(150),
  email: z.string().trim().email("Format email tidak valid.").toLowerCase(),
  phone: z.string().trim().max(30).optional().or(z.literal("")),
  password: z.string().min(8, "Password minimal 8 karakter.").max(100),
  registerAsOrganizer: z.boolean().optional().default(false),
  organizerName: z.string().trim().max(150).optional(),
  organizerSlug: z.string().trim().max(100).optional(),
});

export const loginSchema = z.object({
  email: z.string().trim().email("Format email tidak valid.").toLowerCase(),
  password: z.string().min(1, "Password wajib diisi."),
});

export const refundPolicySchema = z.object({
  allowed: z.boolean().default(false),
  deadlineHoursBeforeEvent: z.number().int().min(0).max(720).optional(),
  maxRefundPercent: z.number().int().min(0).max(100).optional(),
  notes: z.string().max(500).optional(),
});

export const createEventSchema = z.object({
  title: z.string().trim().min(3, "Judul event minimal 3 karakter.").max(255),
  slug: z
    .string()
    .trim()
    .min(2)
    .max(150)
    .regex(/^[a-z0-9-]+$/, "Slug hanya boleh huruf kecil, angka, dan tanda hubung."),
  category: z.string().trim().min(2).max(80),
  description: z.string().trim().min(10, "Deskripsi minimal 10 karakter.").max(5000),
  venueName: z.string().trim().min(2).max(255),
  venueAddress: z.string().trim().max(500).optional().or(z.literal("")),
  venueLat: z.number().min(-90).max(90).nullable().optional(),
  venueLng: z.number().min(-180).max(180).nullable().optional(),
  city: z.string().trim().min(2).max(100),
  coverImageUrl: z.string().trim().max(500).optional().or(z.literal("")),
  eventType: z.enum(["OFFLINE", "ONLINE", "HYBRID"]).default("OFFLINE"),
  startAt: z.string().datetime({ offset: true }).or(z.string().min(10)),
  endAt: z.string().datetime({ offset: true }).or(z.string().min(10)),
  seatingMode: z.enum(["NONE", "GRID", "CANVAS", "HYBRID"]).default("NONE"),
  visibility: z.enum(["PUBLIC", "UNLISTED", "PRIVATE"]).default("PUBLIC"),
  seatLockMinutes: z.number().int().min(1).max(60).default(10),
  refundPolicy: refundPolicySchema.default({ allowed: false }),
});

export const updateEventSchema = createEventSchema.partial().extend({
  status: z.enum(["DRAFT", "PUBLISHED", "ENDED", "CANCELLED"]).optional(),
});

export const ticketTierSchema = z
  .object({
    name: z.string().trim().min(2).max(100),
    colorHex: z
      .string()
      .regex(/^#[0-9A-Fa-f]{6}$/, "Warna harus format hex #RRGGBB.")
      .default("#6E1D2B"),
    price: z.number().min(0, "Harga tidak boleh negatif."),
    quota: z.number().int().min(1, "Kuota minimal 1."),
    isSeated: z.boolean().default(false),
    saleStartAt: z.string().nullable().optional(),
    saleEndAt: z.string().nullable().optional(),
  })
  .refine(
    (v) => {
      if (v.saleStartAt && v.saleEndAt) {
        return new Date(v.saleEndAt) > new Date(v.saleStartAt);
      }
      return true;
    },
    {
      message: "Tanggal akhir penjualan tiket harus setelah tanggal mulai penjualan.",
      path: ["saleEndAt"],
    }
  );

export const updateTicketTierSchema = z
  .object({
    tierId: uuidSchema,
    name: z.string().trim().min(2).max(100).optional(),
    price: z.number().min(0).optional(),
    quota: z.number().int().min(1).optional(),
    saleStartAt: z.string().nullable().optional(),
    saleEndAt: z.string().nullable().optional(),
  })
  .refine(
    (v) => {
      if (v.saleStartAt && v.saleEndAt) {
        return new Date(v.saleEndAt) > new Date(v.saleStartAt);
      }
      return true;
    },
    {
      message: "Tanggal akhir penjualan tiket harus setelah tanggal mulai penjualan.",
      path: ["saleEndAt"],
    }
  );

export const promoCodeSchema = z.object({
  code: z
    .string()
    .trim()
    .min(3)
    .max(50)
    .transform((v) => v.toUpperCase()),
  discountType: z.enum(["PERCENTAGE", "FIXED"]),
  discountValue: z.number().positive("Nilai diskon harus lebih dari 0."),
  maxUses: z.number().int().positive().nullable().optional(),
  maxUsesPerUser: z.number().int().positive().nullable().optional(),
  applicableTierIds: z.array(uuidSchema).nullable().optional(),
  validUntil: z.string().nullable().optional(),
});

export const createStaffSchema = z.object({
  name: z.string().trim().min(2).max(150),
  email: z.string().trim().email().toLowerCase(),
  password: z.string().min(8).max(100).optional(),
  roleName: z.enum(["GATE_SCANNER", "BOX_OFFICE", "OPS_MANAGER"]),
  assignedGate: z.string().trim().min(1).max(100),
});

export const checkoutSchema = z.object({
  eventId: uuidSchema,
  buyerName: z.string().trim().min(2).max(150),
  buyerEmail: z.string().trim().email().toLowerCase(),
  buyerPhone: z.string().trim().max(30).optional().or(z.literal("")),
  promoCode: z.string().trim().max(50).optional().or(z.literal("")),
  waitlistClaimToken: z.string().trim().max(120).optional().or(z.literal("")),
  items: z
    .array(
      z.object({
        tierId: uuidSchema,
        quantity: z.number().int().min(1).max(20),
        seatIds: z.array(uuidSchema).optional(),
        attendees: z
          .array(
            z.object({
              name: z.string().trim().min(2).max(150),
              email: z.string().trim().email().toLowerCase(),
            })
          )
          .optional(),
      })
    )
    .min(1, "Pilih minimal 1 tiket atau kursi."),
});

export const scannerVerifySchema = z.object({
  eventId: uuidSchema,
  qrPayload: z.string().trim().min(5, "Kode QR tidak valid.").max(300),
  scanType: z.enum(["IN", "OUT"]).default("IN"),
  gateName: z.string().trim().min(1).max(100).optional(),
  deviceInfo: z.string().trim().max(300).optional(),
});

export const pageBlockSchema = z.object({
  id: z.string().min(1).max(80),
  type: z.enum([
    "hero",
    "countdown",
    "lineup",
    "rundown",
    "seating_embed",
    "pricing",
    "faq",
    "sponsors",
    "location",
    "custom_html",
  ]),
  data: z.record(z.unknown()),
});

export const saveEventPageSchema = z.object({
  blocks: z.array(pageBlockSchema),
  themeConfig: z
    .object({
      primaryColor: z.string().max(20).optional(),
      accentColor: z.string().max(20).optional(),
      canvasColor: z.string().max(20).optional(),
      fontFamily: z.string().max(80).optional(),
      faviconUrl: z.string().max(500).optional(),
      showPinstripe: z.boolean().optional(),
    })
    .default({}),
  seoMeta: z
    .object({
      title: z.string().max(160).optional(),
      description: z.string().max(320).optional(),
      ogImage: z.string().max(500).optional(),
    })
    .default({}),
  publish: z.boolean().default(false),
});

export const venueElementSchema = z.object({
  id: z.string().min(1).max(80),
  type: z.enum(["stage", "zone_polygon", "aisle", "foh", "facility", "label"]),
  label: z.string().min(1).max(120),
  x: z.number(),
  y: z.number(),
  width: z.number().optional(),
  height: z.number().optional(),
  points: z.array(z.object({ x: z.number(), y: z.number() })).optional(),
  color: z.string().max(20).optional(),
  tierId: uuidSchema.optional(),
  capacity: z.number().int().min(0).optional(),
});

export const saveSeatingSchema = z.object({
  seatingMode: z.enum(["NONE", "GRID", "CANVAS", "HYBRID"]),
  canvasWidth: z.number().int().min(400).max(4000).default(1200),
  canvasHeight: z.number().int().min(300).max(3000).default(800),
  elements: z.array(venueElementSchema),
  seats: z
    .array(
      z.object({
        id: uuidSchema.optional(),
        tierId: uuidSchema,
        zoneName: z.string().max(100).optional().nullable(),
        rowLabel: z.string().max(20).optional().nullable(),
        seatNumber: z.string().max(20).optional().nullable(),
        posX: z.number(),
        posY: z.number(),
        isAccessible: z.boolean().optional().default(false),
        status: z.enum(["AVAILABLE", "BLOCKED"]).optional().default("AVAILABLE"),
      })
    )
    .max(2000, "Maksimal 2.000 kursi individu per denah."),
});

export const waitlistJoinSchema = z.object({
  eventId: uuidSchema,
  tierId: uuidSchema,
  email: z.string().trim().email().toLowerCase(),
  phone: z.string().trim().max(30).optional().or(z.literal("")),
});

export const refundRequestSchema = z.object({
  ticketId: uuidSchema,
  reason: z.string().trim().min(5, "Alasan refund minimal 5 karakter.").max(1000),
});

export const refundReviewSchema = z.object({
  decision: z.enum(["APPROVED", "REJECTED"]),
  reviewNotes: z.string().trim().max(500).optional(),
});

export const domainCreateSchema = z.object({
  eventId: uuidSchema.nullable().optional(),
  hostname: z
    .string()
    .trim()
    .toLowerCase()
    .min(3)
    .max(255)
    .regex(
      /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*$/,
      "Format hostname tidak valid."
    ),
  isCustom: z.boolean().default(true),
});

export const payoutBankSchema = z.object({
  bankName: z.string().trim().min(2).max(100),
  accountNumber: z.string().trim().min(5).max(50),
  accountHolder: z.string().trim().min(2).max(150),
});
