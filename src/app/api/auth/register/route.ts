import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users, organizers, subscriptions } from "@/db/schema";
import { createSession, hashPassword } from "@/lib/auth";
import { registerSchema } from "@/lib/validation";
import { AppError, handleApiError } from "@/lib/http";
import { slugify } from "@/lib/format";
import { checkRateLimit } from "@/lib/rate-limit";

export async function POST(request: Request) {
  try {
    const ip =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
    const rl = checkRateLimit(`register:${ip}`, 20, 60_000);
    if (!rl.allowed) {
      throw new AppError("Terlalu banyak percobaan registrasi. Coba lagi sebentar.", 429, "RATE_LIMITED");
    }

    const body = await request.json();
    const parsed = registerSchema.parse(body);

    const existing = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, parsed.email))
      .limit(1);

    if (existing[0]) {
      throw new AppError("Email sudah terdaftar. Silakan masuk.", 409, "EMAIL_EXISTS");
    }

    const passwordHash = await hashPassword(parsed.password);
    const globalRole = parsed.registerAsOrganizer ? "ORGANIZER" : "USER";

    const createdUser = await db.transaction(async (tx) => {
      const [u] = await tx
        .insert(users)
        .values({
          name: parsed.name,
          email: parsed.email,
          phone: parsed.phone || null,
          passwordHash,
          globalRole,
        })
        .returning({
          id: users.id,
          email: users.email,
          name: users.name,
          globalRole: users.globalRole,
        });

      if (!u) throw new AppError("Gagal membuat akun.", 500);

      if (parsed.registerAsOrganizer) {
        const orgName =
          parsed.organizerName?.trim() || `${parsed.name} Organizer`;
        const baseSlug =
          slugify(parsed.organizerSlug || orgName) || `org-${u.id.slice(0, 6)}`;

        const [org] = await tx
          .insert(organizers)
          .values({
            ownerId: u.id,
            name: orgName,
            slug: baseSlug,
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

      return u;
    });

    await createSession(createdUser.id);
    return NextResponse.json({ user: createdUser }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
