import {
  pgTable,
  pgEnum,
  uuid,
  varchar,
  text,
  numeric,
  boolean,
  integer,
  jsonb,
  timestamp,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

// Enums
export const globalRoleEnum = pgEnum("global_role", [
  "SUPER_ADMIN",
  "ORGANIZER",
  "USER",
]);

export const subscriptionTierEnum = pgEnum("subscription_tier", [
  "STARTER",
  "PRO",
  "ENTERPRISE",
]);

export const seatingModeEnum = pgEnum("seating_mode", [
  "NONE",
  "GRID",
  "CANVAS",
  "HYBRID",
]);

export const eventVisibilityEnum = pgEnum("event_visibility", [
  "PUBLIC",
  "UNLISTED",
  "PRIVATE",
]);

export const eventTypeEnum = pgEnum("event_type", [
  "OFFLINE",
  "ONLINE",
  "HYBRID",
]);

export const seatStatusEnum = pgEnum("seat_status", [
  "AVAILABLE",
  "LOCKED",
  "SOLD",
  "BLOCKED",
]);

// JSON Type Definitions
export interface PayoutBankInfo {
  bankName: string;
  accountNumber: string;
  accountHolder: string;
}

export interface RefundPolicy {
  allowed: boolean;
  deadlineHoursBeforeEvent?: number;
  maxRefundPercent?: number;
  notes?: string;
}

export interface PageBlock {
  id: string;
  type:
    | "hero"
    | "countdown"
    | "lineup"
    | "rundown"
    | "seating_embed"
    | "pricing"
    | "faq"
    | "sponsors"
    | "location"
    | "custom_html";
  data: Record<string, unknown>;
}

export interface PageThemeConfig {
  primaryColor?: string;
  accentColor?: string;
  canvasColor?: string;
  fontFamily?: string;
  faviconUrl?: string;
  showPinstripe?: boolean;
}

export interface PageSeoMeta {
  title?: string;
  description?: string;
  ogImage?: string;
}

export interface VenueCanvasElement {
  id: string;
  type: "stage" | "zone_polygon" | "aisle" | "foh" | "facility" | "label";
  label: string;
  x: number;
  y: number;
  width?: number;
  height?: number;
  points?: Array<{ x: number; y: number }>;
  color?: string;
  tierId?: string;
  capacity?: number;
}

// 1. Users & Sessions
export const users = pgTable("users", {
  id: uuid("id").defaultRandom().primaryKey(),
  email: varchar("email", { length: 255 }).notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  name: varchar("name", { length: 150 }).notNull(),
  phone: varchar("phone", { length: 30 }),
  googleId: varchar("google_id", { length: 120 }).unique(),
  avatarUrl: text("avatar_url"),
  globalRole: globalRoleEnum("global_role").notNull().default("USER"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    ipAddress: varchar("ip_address", { length: 64 }),
    userAgent: text("user_agent"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("idx_sessions_user_id").on(table.userId),
    index("idx_sessions_expires_at").on(table.expiresAt),
  ]
);

// 2. Organizers & Multi-Tenant Domains
export const organizers = pgTable(
  "organizers",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    name: varchar("name", { length: 150 }).notNull(),
    slug: varchar("slug", { length: 100 }).notNull().unique(),
    subscriptionTier: subscriptionTierEnum("subscription_tier")
      .notNull()
      .default("STARTER"),
    commissionRate: numeric("commission_rate", { precision: 5, scale: 2 })
      .notNull()
      .default("5.00"),
    kycStatus: varchar("kyc_status", { length: 30 }).notNull().default("PENDING"),
    kycDocumentUrl: text("kyc_document_url"),
    kycNotes: text("kyc_notes"),
    payoutBankJson: jsonb("payout_bank_json").$type<PayoutBankInfo | null>(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("idx_organizers_owner_id").on(table.ownerId)]
);

// 3. Events, Page Builder & Event Staff
export const events = pgTable(
  "events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizerId: uuid("organizer_id")
      .notNull()
      .references(() => organizers.id, { onDelete: "cascade" }),
    title: varchar("title", { length: 255 }).notNull(),
    slug: varchar("slug", { length: 150 }).notNull(),
    category: varchar("category", { length: 80 }),
    description: text("description"),
    venueName: varchar("venue_name", { length: 255 }),
    venueAddress: text("venue_address"),
    venueLat: numeric("venue_lat", { precision: 10, scale: 7 }),
    venueLng: numeric("venue_lng", { precision: 10, scale: 7 }),
    city: varchar("city", { length: 100 }),
    coverImageUrl: text("cover_image_url"),
    eventType: eventTypeEnum("event_type").notNull().default("OFFLINE"),
    startAt: timestamp("start_at", { withTimezone: true }).notNull(),
    endAt: timestamp("end_at", { withTimezone: true }).notNull(),
    seatingMode: seatingModeEnum("seating_mode").notNull().default("NONE"),
    visibility: eventVisibilityEnum("visibility").notNull().default("PUBLIC"),
    seatLockMinutes: integer("seat_lock_minutes").notNull().default(10),
    refundPolicyJson: jsonb("refund_policy_json")
      .$type<RefundPolicy>()
      .notNull()
      .default({ allowed: false }),
    status: varchar("status", { length: 30 }).notNull().default("DRAFT"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("uq_events_organizer_slug").on(table.organizerId, table.slug),
    index("idx_events_visibility_status").on(table.visibility, table.status),
    index("idx_events_city_start").on(table.city, table.startAt),
  ]
);

export const domains = pgTable(
  "domains",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizerId: uuid("organizer_id")
      .notNull()
      .references(() => organizers.id, { onDelete: "cascade" }),
    eventId: uuid("event_id").references(() => events.id, {
      onDelete: "set null",
    }),
    hostname: varchar("hostname", { length: 255 }).notNull().unique(),
    isCustom: boolean("is_custom").notNull().default(false),
    dnsVerified: boolean("dns_verified").notNull().default(false),
    verificationToken: varchar("verification_token", { length: 120 }),
    sslStatus: varchar("ssl_status", { length: 30 }).notNull().default("PENDING"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("idx_domains_organizer_id").on(table.organizerId),
    index("idx_domains_event_id").on(table.eventId),
  ]
);

export const eventPages = pgTable("event_pages", {
  id: uuid("id").defaultRandom().primaryKey(),
  eventId: uuid("event_id")
    .notNull()
    .unique()
    .references(() => events.id, { onDelete: "cascade" }),
  blocksJson: jsonb("blocks_json").$type<PageBlock[]>().notNull().default([]),
  themeConfigJson: jsonb("theme_config_json")
    .$type<PageThemeConfig>()
    .notNull()
    .default({}),
  seoMetaJson: jsonb("seo_meta_json")
    .$type<PageSeoMeta>()
    .notNull()
    .default({}),
  isPublished: boolean("is_published").notNull().default(false),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const eventStaff = pgTable(
  "event_staff",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    roleName: varchar("role_name", { length: 50 }).notNull(),
    permissionsJson: jsonb("permissions_json")
      .$type<string[]>()
      .notNull()
      .default([]),
    assignedGate: varchar("assigned_gate", { length: 100 }),
    isActive: boolean("is_active").notNull().default(true),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("uq_event_staff_event_user").on(table.eventId, table.userId),
    index("idx_event_staff_user_id").on(table.userId),
  ]
);

export const savedEvents = pgTable(
  "saved_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("uq_saved_events_user_event").on(table.userId, table.eventId),
  ]
);

// 4. Custom Seating Engine & Ticket Tiers
export const venueLayouts = pgTable("venue_layouts", {
  id: uuid("id").defaultRandom().primaryKey(),
  eventId: uuid("event_id")
    .notNull()
    .unique()
    .references(() => events.id, { onDelete: "cascade" }),
  canvasWidth: integer("canvas_width").notNull().default(1200),
  canvasHeight: integer("canvas_height").notNull().default(800),
  elementsJson: jsonb("elements_json")
    .$type<VenueCanvasElement[]>()
    .notNull()
    .default([]),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const ticketTiers = pgTable(
  "ticket_tiers",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 100 }).notNull(),
    colorHex: varchar("color_hex", { length: 7 }).notNull().default("#6E1D2B"),
    price: numeric("price", { precision: 12, scale: 2 }).notNull(),
    quota: integer("quota").notNull(),
    lockedCount: integer("locked_count").notNull().default(0),
    soldCount: integer("sold_count").notNull().default(0),
    isSeated: boolean("is_seated").notNull().default(false),
    saleStartAt: timestamp("sale_start_at", { withTimezone: true }),
    saleEndAt: timestamp("sale_end_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("idx_ticket_tiers_event_id").on(table.eventId)]
);

export const seats = pgTable(
  "seats",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    tierId: uuid("tier_id")
      .notNull()
      .references(() => ticketTiers.id, { onDelete: "cascade" }),
    zoneName: varchar("zone_name", { length: 100 }),
    rowLabel: varchar("row_label", { length: 20 }),
    seatNumber: varchar("seat_number", { length: 20 }),
    posX: numeric("pos_x", { precision: 8, scale: 2 }).notNull(),
    posY: numeric("pos_y", { precision: 8, scale: 2 }).notNull(),
    isAccessible: boolean("is_accessible").notNull().default(false),
    status: seatStatusEnum("status").notNull().default("AVAILABLE"),
    lockedUntil: timestamp("locked_until", { withTimezone: true }),
    lockedBySession: varchar("locked_by_session", { length: 120 }),
    lockedByOrderId: uuid("locked_by_order_id"),
  },
  (table) => [
    index("idx_seats_event_status").on(table.eventId, table.status),
    index("idx_seats_locked_until")
      .on(table.lockedUntil)
      .where(sql`${table.status} = 'LOCKED'`),
    index("idx_seats_tier_id").on(table.tierId),
  ]
);

// 5. Orders, Order Items, Tickets, Promo, Waitlist & Refund
export const promoCodes = pgTable(
  "promo_codes",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    code: varchar("code", { length: 50 }).notNull(),
    discountType: varchar("discount_type", { length: 20 }).notNull(),
    discountValue: numeric("discount_value", {
      precision: 12,
      scale: 2,
    }).notNull(),
    maxUses: integer("max_uses"),
    maxUsesPerUser: integer("max_uses_per_user"),
    usedCount: integer("used_count").notNull().default(0),
    applicableTierIdsJson: jsonb("applicable_tier_ids_json").$type<
      string[] | null
    >(),
    validUntil: timestamp("valid_until", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("uq_promo_codes_event_code").on(table.eventId, table.code),
  ]
);

export const orders = pgTable(
  "orders",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id),
    promoCodeId: uuid("promo_code_id").references(() => promoCodes.id),
    subtotal: numeric("subtotal", { precision: 12, scale: 2 }).notNull(),
    discountAmount: numeric("discount_amount", { precision: 12, scale: 2 })
      .notNull()
      .default("0"),
    platformFee: numeric("platform_fee", { precision: 12, scale: 2 })
      .notNull()
      .default("0"),
    totalAmount: numeric("total_amount", { precision: 12, scale: 2 }).notNull(),
    paymentStatus: varchar("payment_status", { length: 30 })
      .notNull()
      .default("PENDING"),
    paymentRef: varchar("payment_ref", { length: 150 }),
    paymentProvider: varchar("payment_provider", { length: 40 })
      .notNull()
      .default("sandbox"),
    paymentToken: text("payment_token"),
    paymentRedirectUrl: text("payment_redirect_url"),
    buyerName: varchar("buyer_name", { length: 150 }).notNull(),
    buyerEmail: varchar("buyer_email", { length: 255 }).notNull(),
    buyerPhone: varchar("buyer_phone", { length: 30 }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("idx_orders_event_status").on(table.eventId, table.paymentStatus),
    index("idx_orders_user_id").on(table.userId),
    index("idx_orders_expires_pending")
      .on(table.expiresAt)
      .where(sql`${table.paymentStatus} = 'PENDING'`),
  ]
);

export const orderItems = pgTable(
  "order_items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    tierId: uuid("tier_id")
      .notNull()
      .references(() => ticketTiers.id),
    seatId: uuid("seat_id").references(() => seats.id),
    quantity: integer("quantity").notNull().default(1),
    unitPrice: numeric("unit_price", { precision: 12, scale: 2 }).notNull(),
    netUnitPrice: numeric("net_unit_price", {
      precision: 12,
      scale: 2,
    }).notNull(),
    attendeeName: varchar("attendee_name", { length: 150 }).notNull(),
    attendeeEmail: varchar("attendee_email", { length: 255 }).notNull(),
    customAnswersJson: jsonb("custom_answers_json").$type<
      Record<string, string> | null
    >(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("idx_order_items_order_id").on(table.orderId)]
);

export const tickets = pgTable(
  "tickets",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    orderItemId: uuid("order_item_id").references(() => orderItems.id),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id),
    tierId: uuid("tier_id")
      .notNull()
      .references(() => ticketTiers.id),
    seatId: uuid("seat_id").references(() => seats.id),
    attendeeName: varchar("attendee_name", { length: 150 }).notNull(),
    attendeeEmail: varchar("attendee_email", { length: 255 }).notNull(),
    customAnswersJson: jsonb("custom_answers_json").$type<
      Record<string, string> | null
    >(),
    qrPayload: text("qr_payload").notNull(),
    qrTokenHash: text("qr_token_hash").notNull().unique(),
    status: varchar("status", { length: 30 }).notNull().default("VALID"),
    checkedInAt: timestamp("checked_in_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("idx_tickets_order_id").on(table.orderId),
    index("idx_tickets_event_status").on(table.eventId, table.status),
  ]
);

export const waitlists = pgTable(
  "waitlists",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    tierId: uuid("tier_id")
      .notNull()
      .references(() => ticketTiers.id, { onDelete: "cascade" }),
    userId: uuid("user_id").references(() => users.id),
    email: varchar("email", { length: 255 }).notNull(),
    phone: varchar("phone", { length: 30 }),
    status: varchar("status", { length: 30 }).notNull().default("WAITING"),
    claimToken: varchar("claim_token", { length: 120 }).unique(),
    claimExpiresAt: timestamp("claim_expires_at", { withTimezone: true }),
    notifiedAt: timestamp("notified_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("idx_waitlists_event_tier_status").on(
      table.eventId,
      table.tierId,
      table.status
    ),
  ]
);

export const refundRequests = pgTable(
  "refund_requests",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id),
    ticketId: uuid("ticket_id")
      .notNull()
      .references(() => tickets.id),
    requestedByUserId: uuid("requested_by_user_id")
      .notNull()
      .references(() => users.id),
    reason: text("reason"),
    amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
    status: varchar("status", { length: 30 }).notNull().default("PENDING"),
    reviewedByStaffId: uuid("reviewed_by_staff_id").references(
      () => eventStaff.id
    ),
    reviewedByUserId: uuid("reviewed_by_user_id").references(() => users.id),
    reviewNotes: text("review_notes"),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("idx_refund_requests_order_id").on(table.orderId),
    index("idx_refund_requests_ticket_id").on(table.ticketId),
  ]
);

// 6. Ticket Scans & Immutable Audit Trail
export const ticketScans = pgTable(
  "ticket_scans",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    ticketId: uuid("ticket_id")
      .notNull()
      .references(() => tickets.id),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id),
    scannedByStaffId: uuid("scanned_by_staff_id").references(
      () => eventStaff.id
    ),
    scannedByUserId: uuid("scanned_by_user_id")
      .notNull()
      .references(() => users.id),
    scanType: varchar("scan_type", { length: 10 }).notNull().default("IN"),
    gateName: varchar("gate_name", { length: 100 }),
    result: varchar("result", { length: 30 }).notNull(),
    deviceInfo: text("device_info"),
    scannedAt: timestamp("scanned_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("idx_ticket_scans_event_time").on(table.eventId, table.scannedAt),
    index("idx_ticket_scans_ticket_id").on(table.ticketId),
  ]
);

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizerId: uuid("organizer_id")
      .notNull()
      .references(() => organizers.id),
    eventId: uuid("event_id").references(() => events.id),
    actorId: uuid("actor_id")
      .notNull()
      .references(() => users.id),
    action: varchar("action", { length: 100 }).notNull(),
    entityType: varchar("entity_type", { length: 50 }).notNull(),
    entityId: uuid("entity_id").notNull(),
    metadataJson: jsonb("metadata_json").$type<Record<string, unknown> | null>(),
    ipAddress: varchar("ip_address", { length: 64 }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("idx_audit_logs_org_time").on(table.organizerId, table.createdAt),
    index("idx_audit_logs_event_time").on(table.eventId, table.createdAt),
  ]
);

// 7. SaaS Subscriptions, Payouts & Notifications Outbox
export const subscriptions = pgTable(
  "subscriptions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizerId: uuid("organizer_id")
      .notNull()
      .references(() => organizers.id, { onDelete: "cascade" }),
    tier: subscriptionTierEnum("tier").notNull(),
    priceIdr: numeric("price_idr", { precision: 12, scale: 2 }).notNull(),
    billingCycle: varchar("billing_cycle", { length: 20 })
      .notNull()
      .default("MONTHLY"),
    status: varchar("status", { length: 30 }).notNull().default("ACTIVE"),
    currentPeriodStart: timestamp("current_period_start", {
      withTimezone: true,
    })
      .notNull()
      .defaultNow(),
    currentPeriodEnd: timestamp("current_period_end", {
      withTimezone: true,
    }).notNull(),
    paymentRef: varchar("payment_ref", { length: 150 }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("idx_subscriptions_org_id").on(table.organizerId)]
);

export const payouts = pgTable(
  "payouts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizerId: uuid("organizer_id")
      .notNull()
      .references(() => organizers.id),
    eventId: uuid("event_id").references(() => events.id),
    grossSales: numeric("gross_sales", { precision: 12, scale: 2 }).notNull(),
    platformCommission: numeric("platform_commission", {
      precision: 12,
      scale: 2,
    }).notNull(),
    refundsTotal: numeric("refunds_total", { precision: 12, scale: 2 })
      .notNull()
      .default("0"),
    netAmount: numeric("net_amount", { precision: 12, scale: 2 }).notNull(),
    status: varchar("status", { length: 30 }).notNull().default("PENDING"),
    bankSnapshotJson: jsonb("bank_snapshot_json").$type<PayoutBankInfo | null>(),
    disbursementRef: varchar("disbursement_ref", { length: 150 }),
    reviewedByUserId: uuid("reviewed_by_user_id").references(() => users.id),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("idx_payouts_org_status").on(table.organizerId, table.status),
  ]
);

export const notificationLogs = pgTable(
  "notification_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    channel: varchar("channel", { length: 20 }).notNull(),
    recipient: varchar("recipient", { length: 255 }).notNull(),
    subject: varchar("subject", { length: 255 }),
    body: text("body").notNull(),
    eventId: uuid("event_id").references(() => events.id, {
      onDelete: "set null",
    }),
    orderId: uuid("order_id").references(() => orders.id, {
      onDelete: "set null",
    }),
    status: varchar("status", { length: 20 }).notNull().default("SENT"),
    provider: varchar("provider", { length: 40 }).notNull().default("sandbox"),
    metadataJson: jsonb("metadata_json").$type<Record<string, unknown> | null>(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("idx_notification_logs_created").on(table.createdAt)]
);
