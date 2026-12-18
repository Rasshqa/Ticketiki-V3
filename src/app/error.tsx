"use client";

import { useEffect } from "react";
import { ErrorStateCard } from "@/components/ui/ErrorStateCard";

export default function AppErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[Ticketiki UI Error Boundary]", error);
  }, [error]);

  return (
    <ErrorStateCard
      statusCode="500"
      codeLabel="ERR_RUNTIME_FAILURE"
      title="Terjadi kendala tak terduga saat memuat halaman"
      description="Sistem menghentikan proses untuk menjaga keamanan data Anda. Tidak ada transaksi ganda yang dibuat dari gangguan ini."
      hint="Klik Coba Muat Ulang di bawah. Jika kendala berlanjut, kembali ke beranda atau periksa status pesanan Anda di My Tickets."
      digest={error.digest}
      onRetry={() => reset()}
      primaryHref="/"
      primaryLabel="Kembali ke Beranda"
      secondaryHref="/my-tickets"
      secondaryLabel="Cek My Tickets"
    />
  );
}
