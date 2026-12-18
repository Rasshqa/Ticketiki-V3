import crypto from "crypto";
import { NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { domains, events } from "@/db/schema";
import { requireOrganizerContext, SUBSCRIPTION_PLANS } from "@/lib/rbac";
import { domainCreateSchema, uuidSchema } from "@/lib/validation";
import { recordAuditLog } from "@/lib/audit";
import { getRequestIp } from "@/lib/auth";
import { AppError, handleApiError } from "@/lib/http";

export async function GET() {
  try {
    const { organizer } = await requireOrganizerContext();

    const rows = await db
      .select({
        domain: domains,
        eventTitle: events.title,
        eventSlug: events.slug,
      })
      .from(domains)
      .leftJoin(events, eq(domains.eventId, events.id))
      .where(eq(domains.organizerId, organizer.id))
      .orderBy(desc(domains.createdAt));

    return NextResponse.json({
      domains: rows,
      plan: SUBSCRIPTION_PLANS[organizer.subscriptionTier],
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    const { user, organizer } = await requireOrganizerContext();
    const ip = await getRequestIp();
    const parsed = domainCreateSchema.parse(await request.json());

    const plan = SUBSCRIPTION_PLANS[organizer.subscriptionTier];
    if (parsed.isCustom && !plan.allowCustomDomain) {
      throw new AppError(
        "Custom Domain memerlukan paket Pro atau Enterprise.",
        403,
        "PLAN_UPGRADE_REQUIRED"
      );
    }

    if (parsed.eventId) {
      const [ev] = await db
        .select({ id: events.id })
        .from(events)
        .where(
          and(eq(events.id, parsed.eventId), eq(events.organizerId, organizer.id))
        )
        .limit(1);
      if (!ev) {
        throw new AppError("Event bukan milik Organizer Anda.", 403);
      }
    }

    const verificationToken = parsed.isCustom
      ? `ticketiki-verify-${crypto.randomBytes(10).toString("hex")}`
      : null;

    const created = await db.transaction(async (tx) => {
      const [dom] = await tx
        .insert(domains)
        .values({
          organizerId: organizer.id,
          eventId: parsed.eventId ?? null,
          hostname: parsed.hostname,
          isCustom: parsed.isCustom,
          dnsVerified: !parsed.isCustom,
          verificationToken,
          sslStatus: parsed.isCustom ? "PENDING" : "ACTIVE",
        })
        .returning();

      if (dom) {
        await recordAuditLog(
          {
            organizerId: organizer.id,
            eventId: parsed.eventId ?? null,
            actorId: user.id,
            action: "DOMAIN_ADDED",
            entityType: "domain",
            entityId: dom.id,
            metadata: { hostname: dom.hostname, isCustom: dom.isCustom },
            ipAddress: ip,
          },
          tx
        );
      }
      return dom;
    });

    return NextResponse.json({ domain: created }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(request: Request) {
  try {
    const { user, organizer } = await requireOrganizerContext();
    const ip = await getRequestIp();
    const url = new URL(request.url);
    const domainId = uuidSchema.parse(url.searchParams.get("domainId"));

    await db.transaction(async (tx) => {
      await tx
        .delete(domains)
        .where(
          and(eq(domains.id, domainId), eq(domains.organizerId, organizer.id))
        );
      await recordAuditLog(
        {
          organizerId: organizer.id,
          actorId: user.id,
          action: "DOMAIN_DELETED",
          entityType: "domain",
          entityId: domainId,
          ipAddress: ip,
        },
        tx
      );
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
