import { NextResponse } from "next/server";
import { releaseExpiredLocks } from "@/lib/seating-lock";
import { getCurrentUser } from "@/lib/auth";
import { AppError, handleApiError } from "@/lib/http";

export async function POST(request: Request) {
  try {
    const authHeader = request.headers.get("authorization");
    const expectedSecret = process.env.CRON_SECRET;
    const isCronAuth =
      Boolean(expectedSecret) && authHeader === `Bearer ${expectedSecret}`;

    if (!isCronAuth) {
      const user = await getCurrentUser();
      if (!user || user.globalRole !== "SUPER_ADMIN") {
        throw new AppError("Unauthorized cron invocation.", 401);
      }
    }

    const stats = await releaseExpiredLocks();
    return NextResponse.json({ ok: true, ...stats });
  } catch (err) {
    return handleApiError(err);
  }
}
