import crypto from "crypto";

function getQrSecret(): string {
  const secret = process.env.QR_HMAC_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error("QR_HMAC_SECRET is missing or too short.");
  }
  return secret;
}

export function signTicketQr(ticketId: string, eventId: string): string {
  const sig = crypto
    .createHmac("sha256", getQrSecret())
    .update(`${ticketId}:${eventId}`)
    .digest("hex")
    .slice(0, 32);
  return `${ticketId}.${sig}`;
}

export function hashQrPayload(payload: string): string {
  return crypto.createHash("sha256").update(payload).digest("hex");
}

export interface ParsedQrVerification {
  valid: boolean;
  ticketId: string | null;
}

export function verifyTicketQrPayload(
  payload: string,
  expectedEventId: string
): ParsedQrVerification {
  const trimmed = payload.trim();
  const dotIdx = trimmed.indexOf(".");
  if (dotIdx <= 0 || dotIdx !== trimmed.lastIndexOf(".")) {
    return { valid: false, ticketId: null };
  }
  const ticketId = trimmed.slice(0, dotIdx);
  const providedSig = trimmed.slice(dotIdx + 1);
  if (providedSig.length !== 32) {
    return { valid: false, ticketId: null };
  }

  const expectedPayload = signTicketQr(ticketId, expectedEventId);
  const expectedSig = expectedPayload.slice(ticketId.length + 1);

  const a = Buffer.from(providedSig, "utf8");
  const b = Buffer.from(expectedSig, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { valid: false, ticketId };
  }

  return { valid: true, ticketId };
}
