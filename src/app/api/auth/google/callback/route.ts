import crypto from "crypto";
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { organizers, subscriptions, users } from "@/db/schema";
import { createSession } from "@/lib/auth";
import { slugify } from "@/lib/format";
import {
  exchangeGoogleCodeForProfile,
  getGoogleOAuthConfig,
  GOOGLE_OAUTH_COOKIE,
  safeEqualString,
  sanitizeNextPath,
} from "@/lib/google-oauth";

interface StoredOAuthCookie {
  state?: string;
  codeVerifier?: string;
  nextPath?: string | null;
  registerAsOrganizer?: boolean;
}

export async function GET(request: Request) {
  const reqUrl = new URL(request.url);
  const redirectError = (code: string) =>
    NextResponse.redirect(new URL(`/auth?error=${code}`, reqUrl.origin));

  const config = getGoogleOAuthConfig(reqUrl.origin);
  if (!config) return redirectError("google_not_configured");

  const oauthError = reqUrl.searchParams.get("error");
  if (oauthError) return redirectError("google_cancelled");

  const code = reqUrl.searchParams.get("code");
  const state = reqUrl.searchParams.get("state");
  if (!code || !state) return redirectError("google_state_invalid");

  const cookieStore = await cookies();
  const rawCookie = cookieStore.get(GOOGLE_OAUTH_COOKIE)?.value;
  cookieStore.delete(GOOGLE_OAUTH_COOKIE);

  if (!rawCookie) return redirectError("google_state_invalid");

  let stored: StoredOAuthCookie;
  try {
    stored = JSON.parse(rawCookie) as StoredOAuthCookie;
  } catch {
    return redirectError("google_state_invalid");
  }

  if (
    !stored.state ||
    !stored.codeVerifier ||
    !safeEqualString(state, stored.state)
  ) {
    return redirectError("google_state_invalid");
  }

  try {
    const profile = await exchangeGoogleCodeForProfile({
      code,
      codeVerifier: stored.codeVerifier,
      config,
    });

    if (!profile.emailVerified) {
      return redirectError("google_email_unverified");
    }

    const userRow = await db.transaction(async (tx) => {
      // 1. Match existing user by google_id
      const byGoogle = await tx
        .select()
        .from(users)
        .where(eq(users.googleId, profile.sub))
        .limit(1);

      if (byGoogle[0]) {
        const [updated] = await tx
          .update(users)
          .set({
            name: byGoogle[0].name || profile.name,
            avatarUrl: profile.picture ?? byGoogle[0].avatarUrl,
            updatedAt: new Date(),
          })
          .where(eq(users.id, byGoogle[0].id))
          .returning();
        return updated ?? byGoogle[0];
      }

      // 2. Link existing verified-email account to Google seamlessly
      const byEmail = await tx
        .select()
        .from(users)
        .where(eq(users.email, profile.email))
        .limit(1);

      if (byEmail[0]) {
        const [linked] = await tx
          .update(users)
          .set({
            googleId: profile.sub,
            avatarUrl: profile.picture ?? byEmail[0].avatarUrl,
            updatedAt: new Date(),
          })
          .where(eq(users.id, byEmail[0].id))
          .returning();
        return linked ?? byEmail[0];
      }

      // 3. Create new user account (and optional Organizer tenant if requested)
      const globalRole = stored.registerAsOrganizer ? "ORGANIZER" : "USER";
      const unusablePasswordHash = `oauth-google:${crypto.randomBytes(32).toString("hex")}`;

      const [created] = await tx
        .insert(users)
        .values({
          email: profile.email,
          name: profile.name,
          passwordHash: unusablePasswordHash,
          googleId: profile.sub,
          avatarUrl: profile.picture,
          globalRole,
        })
        .returning();

      if (!created) throw new Error("Gagal membuat akun pengguna Google.");

      if (stored.registerAsOrganizer) {
        const orgName = `${profile.name} Organizer`;
        const orgSlug = `${slugify(profile.name) || "org"}-${created.id.slice(0, 6)}`;
        const [org] = await tx
          .insert(organizers)
          .values({
            ownerId: created.id,
            name: orgName,
            slug: orgSlug,
            subscriptionTier: "STARTER",
            commissionRate: "5.00",
            kycStatus: "PENDING",
          })
          .returning();

        if (org) {
          await tx.insert(subscriptions).values({
            organizerId: org.id,
            tier: "STARTER",
            priceIdr: "0.00",
            billingCycle: "MONTHLY",
            status: "ACTIVE",
            currentPeriodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
          });
        }
      }

      return created;
    });

    await createSession(userRow.id);

    const safeNext = sanitizeNextPath(stored.nextPath);
    const destination =
      safeNext ||
      (userRow.globalRole === "SUPER_ADMIN"
        ? "/admin"
        : userRow.globalRole === "ORGANIZER"
          ? "/organizer"
          : "/my-tickets");

    return NextResponse.redirect(new URL(destination, reqUrl.origin));
  } catch (err) {
    console.error("[Ticketiki Google OAuth Error]", err);
    return redirectError("google_failed");
  }
}
