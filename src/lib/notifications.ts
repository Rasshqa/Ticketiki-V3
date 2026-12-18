import { db, type AppDb } from "@/db";
import { notificationLogs } from "@/db/schema";

type DbExecutor = Pick<AppDb, "insert">;

export interface NotificationInput {
  channel: "EMAIL" | "WHATSAPP";
  recipient: string;
  subject?: string | null;
  body: string;
  eventId?: string | null;
  orderId?: string | null;
  metadata?: Record<string, unknown> | null;
}

export async function sendNotification(
  input: NotificationInput,
  executor: DbExecutor = db
): Promise<void> {
  const provider =
    input.channel === "EMAIL"
      ? process.env.EMAIL_PROVIDER || "sandbox"
      : process.env.WHATSAPP_PROVIDER || "sandbox";

  // Production adapter point: integrate Resend / WhatsApp Cloud API when API keys are set.
  // Always persist to notification_logs so Organizer & QA can inspect sent E-Tickets & Waitlist alerts.
  await executor.insert(notificationLogs).values({
    channel: input.channel,
    recipient: input.recipient,
    subject: input.subject ?? null,
    body: input.body,
    eventId: input.eventId ?? null,
    orderId: input.orderId ?? null,
    status: "SENT",
    provider,
    metadataJson: input.metadata ?? null,
  });
}
