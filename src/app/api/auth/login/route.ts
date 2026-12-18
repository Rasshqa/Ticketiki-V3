import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { createSession, verifyPassword } from "@/lib/auth";
import { loginSchema } from "@/lib/validation";
import { AppError, handleApiError } from "@/lib/http";
import { checkRateLimit } from "@/lib/rate-limit";

export async function POST(request: Request) {
  try {
    const ip =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
    const rl = checkRateLimit(`login:${ip}`, 30, 60_000);
    if (!rl.allowed) {
      throw new AppError("Terlalu banyak percobaan login. Tunggu 1 menit.", 429, "RATE_LIMITED");
    }

    const body = await request.json();
    const parsed = loginSchema.parse(body);

    const rows = await db
      .select()
      .from(users)
      .where(eq(users.email, parsed.email))
      .limit(1);

    const user = rows[0];
    if (!user) {
      throw new AppError("Email atau password salah.", 401, "INVALID_CREDENTIALS");
    }

    const ok = await verifyPassword(parsed.password, user.passwordHash);
    if (!ok) {
      throw new AppError("Email atau password salah.", 401, "INVALID_CREDENTIALS");
    }

    await createSession(user.id);

    return NextResponse.json({
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        globalRole: user.globalRole,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
