import crypto from "crypto";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { and, eq, gt } from "drizzle-orm";
import { db } from "@/db";
import { sessions, users, organizers, eventStaff } from "@/db/schema";

export const SESSION_COOKIE_NAME = "ticketiki_session";
const SESSION_DURATION_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString("hex");
  const derivedKey = await new Promise<Buffer>((resolve, reject) => {
    crypto.scrypt(password, salt, 64, (err, key) => {
      if (err) reject(err);
      else resolve(key);
    });
  });
  return `${salt}:${derivedKey.toString("hex")}`;
}

export async function verifyPassword(
  password: string,
  storedHash: string
): Promise<boolean> {
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const derivedKey = await new Promise<Buffer>((resolve, reject) => {
    crypto.scrypt(password, salt, 64, (err, key) => {
      if (err) reject(err);
      else resolve(key);
    });
  });
  const storedBuf = Buffer.from(keyHex, "hex");
  if (storedBuf.length !== derivedKey.length) return false;
  return crypto.timingSafeEqual(storedBuf, derivedKey);
}

function hashSessionToken(token: string): string {
  const secret = process.env.SESSION_SECRET || "ticketiki-dev-session-secret";
  return crypto.createHmac("sha256", secret).update(token).digest("hex");
}

export async function createSession(userId: string): Promise<string> {
  const rawToken = crypto.randomBytes(32).toString("hex");
  const tokenHash = hashSessionToken(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_DURATION_MS);

  const reqHeaders = await headers();
  const ip =
    reqHeaders.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    reqHeaders.get("x-real-ip") ||
    null;
  const userAgent = reqHeaders.get("user-agent") || null;

  await db.insert(sessions).values({
    userId,
    tokenHash,
    ipAddress: ip,
    userAgent,
    expiresAt,
  });

  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });

  return rawToken;
}

export async function destroySession(): Promise<void> {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (rawToken) {
    const tokenHash = hashSessionToken(rawToken);
    await db.delete(sessions).where(eq(sessions.tokenHash, tokenHash));
  }
  cookieStore.delete(SESSION_COOKIE_NAME);
}

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  phone: string | null;
  globalRole: "SUPER_ADMIN" | "ORGANIZER" | "USER";
  organizer: {
    id: string;
    name: string;
    slug: string;
    subscriptionTier: "STARTER" | "PRO" | "ENTERPRISE";
    commissionRate: string;
    kycStatus: string;
  } | null;
  staffAssignments: Array<{
    staffId: string;
    eventId: string;
    roleName: string;
    permissions: string[];
    assignedGate: string | null;
  }>;
}

export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!rawToken) return null;

  const tokenHash = hashSessionToken(rawToken);
  const now = new Date();

  const rows = await db
    .select({
      sessionId: sessions.id,
      userId: users.id,
      email: users.email,
      name: users.name,
      phone: users.phone,
      globalRole: users.globalRole,
    })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, now)))
    .limit(1);

  const row = rows[0];
  if (!row) return null;

  const [orgRows, staffRows] = await Promise.all([
    db
      .select({
        id: organizers.id,
        name: organizers.name,
        slug: organizers.slug,
        subscriptionTier: organizers.subscriptionTier,
        commissionRate: organizers.commissionRate,
        kycStatus: organizers.kycStatus,
      })
      .from(organizers)
      .where(eq(organizers.ownerId, row.userId))
      .limit(1),
    db
      .select({
        staffId: eventStaff.id,
        eventId: eventStaff.eventId,
        roleName: eventStaff.roleName,
        permissionsJson: eventStaff.permissionsJson,
        assignedGate: eventStaff.assignedGate,
      })
      .from(eventStaff)
      .where(
        and(eq(eventStaff.userId, row.userId), eq(eventStaff.isActive, true))
      ),
  ]);

  return {
    id: row.userId,
    email: row.email,
    name: row.name,
    phone: row.phone,
    globalRole: row.globalRole,
    organizer: orgRows[0] ?? null,
    staffAssignments: staffRows.map((s) => ({
      staffId: s.staffId,
      eventId: s.eventId,
      roleName: s.roleName,
      permissions: s.permissionsJson ?? [],
      assignedGate: s.assignedGate,
    })),
  };
});

export async function getRequestIp(): Promise<string | null> {
  const reqHeaders = await headers();
  return (
    reqHeaders.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    reqHeaders.get("x-real-ip") ||
    null
  );
}
