import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { AuthError } from "./rbac";

export class AppError extends Error {
  status: number;
  code: string;

  constructor(message: string, status = 400, code = "BAD_REQUEST") {
    super(message);
    this.name = "AppError";
    this.status = status;
    this.code = code;
  }
}

const ERROR_HINTS: Record<string, string> = {
  UNAUTHORIZED: "Silakan masuk ke akun Ticketiki Anda terlebih dahulu.",
  FORBIDDEN:
    "Pastikan Anda menggunakan akun dengan role atau tenant Organizer yang tepat.",
  SEAT_CONFLICT:
    "Pilih kursi lain yang masih tersedia di peta, lalu lanjutkan checkout.",
  QUOTA_EXCEEDED:
    "Kurangi jumlah tiket atau daftarkan email Anda ke Waitlist.",
  PROMO_EXPIRED:
    "Hapus kode promo lama atau gunakan kode promo lain yang masih aktif.",
  KYC_REQUIRED:
    "Hubungi Super Admin untuk menyetujui verifikasi KYC akun Organizer Anda.",
  PLAN_UPGRADE_REQUIRED:
    "Upgrade ke paket Pro di menu Organizer Studio -> Langganan SaaS.",
  VALIDATION_ERROR:
    "Periksa kembali format input dan rentang tanggal yang Anda masukkan.",
  CONFLICT: "Gunakan slug, kode promo, atau email lain yang belum terdaftar.",
};

export function handleApiError(err: unknown): NextResponse {
  if (err instanceof AuthError) {
    const code = err.status === 401 ? "UNAUTHORIZED" : "FORBIDDEN";
    return NextResponse.json(
      { error: err.message, code, hint: ERROR_HINTS[code] },
      { status: err.status }
    );
  }

  if (err instanceof AppError) {
    return NextResponse.json(
      {
        error: err.message,
        code: err.code,
        hint: ERROR_HINTS[err.code] ?? null,
      },
      { status: err.status }
    );
  }

  if (err instanceof ZodError) {
    const first = err.errors[0];
    return NextResponse.json(
      {
        error: first?.message || "Input tidak valid.",
        code: "VALIDATION_ERROR",
        hint: ERROR_HINTS.VALIDATION_ERROR,
        issues: err.errors.map((e) => ({
          path: e.path.join("."),
          message: e.message,
        })),
      },
      { status: 400 }
    );
  }

  // Handle unique constraint violations safely without leaking raw Postgres errors
  if (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code?: string }).code === "23505"
  ) {
    return NextResponse.json(
      {
        error: "Data duplikat terdeteksi. Gunakan nilai unik lain.",
        code: "CONFLICT",
        hint: ERROR_HINTS.CONFLICT,
      },
      { status: 409 }
    );
  }

  console.error("[Ticketiki API Error]", err);
  return NextResponse.json(
    {
      error: "Terjadi kesalahan internal server. Silakan coba beberapa saat lagi.",
      code: "INTERNAL_ERROR",
      hint: "Muat ulang halaman atau ulangi aksi dalam beberapa saat.",
    },
    { status: 500 }
  );
}
