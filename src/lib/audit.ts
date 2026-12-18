import { db, type AppDb } from "@/db";
import { auditLogs } from "@/db/schema";

type DbExecutor = Pick<AppDb, "insert">;

export interface AuditLogInput {
  organizerId: string;
  eventId?: string | null;
  actorId: string;
  action: string;
  entityType: string;
  entityId: string;
  metadata?: Record<string, unknown> | null;
  ipAddress?: string | null;
}

/**
 * Records an immutable audit trail entry.
 * Pass `tx` when calling inside `db.transaction()` so audit logging stays atomic with mutations.
 */
export async function recordAuditLog(
  input: AuditLogInput,
  executor: DbExecutor = db
): Promise<void> {
  await executor.insert(auditLogs).values({
    organizerId: input.organizerId,
    eventId: input.eventId ?? null,
    actorId: input.actorId,
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId,
    metadataJson: input.metadata ?? null,
    ipAddress: input.ipAddress ?? null,
  });
}
