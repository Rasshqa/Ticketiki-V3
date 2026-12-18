import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { eventPages, type PageBlock } from "@/db/schema";
import { requireOwnedEvent } from "@/lib/rbac";
import { saveEventPageSchema, uuidSchema } from "@/lib/validation";
import { sanitizeCustomCss, sanitizeCustomHtml } from "@/lib/sanitize";
import { recordAuditLog } from "@/lib/audit";
import { getRequestIp } from "@/lib/auth";
import { handleApiError } from "@/lib/http";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    uuidSchema.parse(id);
    const { event } = await requireOwnedEvent(id);

    const [page] = await db
      .select()
      .from(eventPages)
      .where(eq(eventPages.eventId, event.id))
      .limit(1);

    return NextResponse.json({ event, page: page ?? null });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    uuidSchema.parse(id);
    const { user, organizer, event } = await requireOwnedEvent(id);
    const ip = await getRequestIp();
    const parsed = saveEventPageSchema.parse(await request.json());

    // Sanitize every custom_html block strictly before saving to Postgres
    const sanitizedBlocks: PageBlock[] = parsed.blocks.map((block) => {
      if (block.type !== "custom_html") return block;
      const rawHtml = typeof block.data.html === "string" ? block.data.html : "";
      const rawCss = typeof block.data.css === "string" ? block.data.css : "";
      const scopeClass = `custom-block-${block.id.replace(/[^a-zA-Z0-9_-]/g, "")}`;
      return {
        ...block,
        data: {
          ...block.data,
          html: sanitizeCustomHtml(rawHtml),
          css: sanitizeCustomCss(rawCss, scopeClass),
          scopeClass,
        },
      };
    });

    const saved = await db.transaction(async (tx) => {
      const existing = await tx
        .select({ id: eventPages.id })
        .from(eventPages)
        .where(eq(eventPages.eventId, event.id))
        .limit(1);

      let pageRow;
      if (existing[0]) {
        const [updated] = await tx
          .update(eventPages)
          .set({
            blocksJson: sanitizedBlocks,
            themeConfigJson: parsed.themeConfig,
            seoMetaJson: parsed.seoMeta,
            isPublished: parsed.publish ? true : undefined,
            updatedAt: new Date(),
          })
          .where(eq(eventPages.eventId, event.id))
          .returning();
        pageRow = updated;
      } else {
        const [inserted] = await tx
          .insert(eventPages)
          .values({
            eventId: event.id,
            blocksJson: sanitizedBlocks,
            themeConfigJson: parsed.themeConfig,
            seoMetaJson: parsed.seoMeta,
            isPublished: parsed.publish,
          })
          .returning();
        pageRow = inserted;
      }

      await recordAuditLog(
        {
          organizerId: organizer.id,
          eventId: event.id,
          actorId: user.id,
          action: parsed.publish ? "EVENT_PAGE_PUBLISHED" : "EVENT_PAGE_SAVED",
          entityType: "event_page",
          entityId: pageRow?.id ?? event.id,
          metadata: { blockCount: sanitizedBlocks.length },
          ipAddress: ip,
        },
        tx
      );

      return pageRow;
    });

    if (parsed.publish) {
      revalidateTag(`event-page-${event.id}`);
    }

    return NextResponse.json({ page: saved });
  } catch (err) {
    return handleApiError(err);
  }
}
