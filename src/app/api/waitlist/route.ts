import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { ticketTiers, waitlists } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { waitlistJoinSchema } from "@/lib/validation";
import { AppError, handleApiError } from "@/lib/http";

export async function POST(request: Request) {
  try {
    const user = await getCurrentUser();
    const parsed = waitlistJoinSchema.parse(await request.json());

    const [tier] = await db
      .select()
      .from(ticketTiers)
      .where(
        and(
          eq(ticketTiers.id, parsed.tierId),
          eq(ticketTiers.eventId, parsed.eventId)
        )
      )
      .limit(1);

    if (!tier) {
      throw new AppError("Kategori tiket tidak ditemukan.", 404);
    }

    const existing = await db
      .select()
      .from(waitlists)
      .where(
        and(
          eq(waitlists.eventId, parsed.eventId),
          eq(waitlists.tierId, parsed.tierId),
          eq(waitlists.email, parsed.email),
          eq(waitlists.status, "WAITING")
        )
      )
      .limit(1);

    if (existing[0]) {
      return NextResponse.json({
        waitlist: existing[0],
        message: "Email Anda sudah terdaftar dalam antrean waitlist tier ini.",
      });
    }

    const [created] = await db
      .insert(waitlists)
      .values({
        eventId: parsed.eventId,
        tierId: parsed.tierId,
        userId: user?.id ?? null,
        email: parsed.email,
        phone: parsed.phone || null,
        status: "WAITING",
      })
      .returning();

    return NextResponse.json(
      {
        waitlist: created,
        message:
          "Berhasil masuk daftar tunggu. Kami akan mengirim tautan klaim (30 menit) begitu kursi tersedia kembali.",
      },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
