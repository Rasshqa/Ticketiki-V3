"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Clock,
  CheckCircle2,
  XCircle,
  ShieldCheck,
  ExternalLink,
  RefreshCw,
  CreditCard,
} from "lucide-react";
import { formatIdr } from "@/lib/format";

declare global {
  interface Window {
    snap?: {
      pay: (
        snapToken: string,
        callbacks?: {
          onSuccess?: (result: unknown) => void;
          onPending?: (result: unknown) => void;
          onError?: (result: unknown) => void;
          onClose?: () => void;
        }
      ) => void;
    };
  }
}

interface CheckoutOrder {
  id: string;
  subtotal: string;
  discountAmount: string;
  platformFee: string;
  totalAmount: string;
  paymentStatus: string;
  paymentRef: string | null;
  paymentProvider: string;
  paymentToken: string | null;
  paymentRedirectUrl: string | null;
  buyerName: string;
  buyerEmail: string;
  expiresAt: string;
}

interface CheckoutItem {
  id: string;
  quantity: number;
  unitPrice: string;
  netUnitPrice: string;
  tierName: string;
  seatNumber: string | null;
  zoneName: string | null;
}

export function CheckoutClient({
  order,
  eventTitle,
  eventSlug,
  items,
  midtransClientKey,
  midtransIsProduction,
}: {
  order: CheckoutOrder;
  eventTitle: string;
  eventSlug: string;
  items: CheckoutItem[];
  midtransClientKey: string | null;
  midtransIsProduction: boolean;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [status, setStatus] = useState(order.paymentStatus);
  const [secondsLeft, setSecondsLeft] = useState(() =>
    Math.max(
      0,
      Math.floor((new Date(order.expiresAt).getTime() - Date.now()) / 1000)
    )
  );
  const [snapReady, setSnapReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isMidtrans = order.paymentProvider === "midtrans";

  // Countdown timer synced to atomic seat-lock expiry
  useEffect(() => {
    if (status !== "PENDING") return;
    const timer = setInterval(() => {
      const diff = Math.max(
        0,
        Math.floor((new Date(order.expiresAt).getTime() - Date.now()) / 1000)
      );
      setSecondsLeft(diff);
      if (diff === 0) {
        setStatus("EXPIRED");
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [order.expiresAt, status]);

  // Load official Midtrans Snap JS script when provider is midtrans
  useEffect(() => {
    if (!isMidtrans || status !== "PENDING" || !midtransClientKey) return;
    if (window.snap) {
      setSnapReady(true);
      return;
    }

    const scriptId = "ticketiki-midtrans-snap-js";
    const existing = document.getElementById(scriptId) as HTMLScriptElement | null;
    if (existing) {
      const onLoad = () => setSnapReady(true);
      existing.addEventListener("load", onLoad);
      return () => existing.removeEventListener("load", onLoad);
    }

    const script = document.createElement("script");
    script.id = scriptId;
    script.src = midtransIsProduction
      ? "https://app.midtrans.com/snap/snap.js"
      : "https://app.sandbox.midtrans.com/snap/snap.js";
    script.setAttribute("data-client-key", midtransClientKey);
    script.async = true;
    script.onload = () => setSnapReady(true);
    script.onerror = () =>
      setError(
        "Skrip popup Midtrans Snap gagal dimuat. Gunakan tombol Buka Halaman Midtrans di bawah."
      );
    document.body.appendChild(script);
  }, [isMidtrans, status, midtransClientKey, midtransIsProduction]);

  const syncMidtransStatus = useCallback(async () => {
    if (!isMidtrans) return;
    setSyncing(true);
    setError(null);
    try {
      const res = await fetch("/api/payments/midtrans/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId: order.id }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Gagal memeriksa status pembayaran Midtrans.");
        return;
      }
      setStatus(data.status);
      if (data.status === "PAID") {
        setInfoMsg(null);
        router.refresh();
      } else if (data.status === "PENDING") {
        setInfoMsg(
          data.transactionStatus === "not_started"
            ? "Silakan klik Bayar dengan Midtrans Snap dan pilih metode pembayaran."
            : `Status Midtrans saat ini: ${data.transactionStatus.toUpperCase()} (${data.paymentType || "menunggu pembayaran"}). Klik Cek Status Pembayaran setelah transfer selesai.`
        );
      }
    } catch {
      setError("Koneksi terputus saat mengecek status Midtrans.");
    } finally {
      setSyncing(false);
    }
  }, [isMidtrans, order.id, router]);

  // Automatically sync when returning from Midtrans redirect callback (?midtrans=finish)
  useEffect(() => {
    if (
      isMidtrans &&
      status === "PENDING" &&
      searchParams.get("midtrans") === "finish"
    ) {
      void syncMidtransStatus();
    }
  }, [isMidtrans, status, searchParams, syncMidtransStatus]);

  function openMidtransSnap() {
    setError(null);
    setInfoMsg(null);
    if (!order.paymentToken) {
      if (order.paymentRedirectUrl) {
        window.open(order.paymentRedirectUrl, "_blank", "noopener,noreferrer");
      } else {
        setError("Token pembayaran Midtrans tidak tersedia.");
      }
      return;
    }

    if (!window.snap) {
      if (order.paymentRedirectUrl) {
        window.location.href = order.paymentRedirectUrl;
        return;
      }
      setError("Popup Midtrans Snap masih memuat. Coba klik sekali lagi.");
      return;
    }

    window.snap.pay(order.paymentToken, {
      onSuccess: () => {
        void syncMidtransStatus();
      },
      onPending: () => {
        setInfoMsg(
          "Instruksi pembayaran dibuat. Selesaikan pembayaran lalu klik Cek Status Pembayaran."
        );
        void syncMidtransStatus();
      },
      onError: () => {
        setError(
          "Pembayaran di Midtrans gagal atau ditolak. Anda masih dapat mencoba metode pembayaran lain sebelum timer habis."
        );
      },
      onClose: () => {
        void syncMidtransStatus();
      },
    });
  }

  async function cancelOrder() {
    setBusy(true);
    setError(null);
    try {
      const endpoint = isMidtrans
        ? "/api/payments/midtrans/cancel"
        : "/api/payments/sandbox/confirm";
      const payload = isMidtrans
        ? { orderId: order.id }
        : { orderId: order.id, action: "CANCEL" };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Gagal membatalkan pesanan.");
        return;
      }
      setStatus(data.status);
    } catch {
      setError("Koneksi terputus saat membatalkan pesanan.");
    } finally {
      setBusy(false);
    }
  }

  async function confirmLocalSandboxPay() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/payments/sandbox/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId: order.id, action: "PAY" }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Gagal memproses pembayaran.");
        return;
      }
      setStatus(data.status);
      if (data.status === "PAID") {
        router.refresh();
      }
    } catch {
      setError("Koneksi terputus saat menghubungi payment gateway.");
    } finally {
      setBusy(false);
    }
  }

  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, "0");
  const secs = String(secondsLeft % 60).padStart(2, "0");

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="overflow-hidden rounded-3xl border border-border-subtle bg-surface shadow-warm-md">
        <div className="bg-maroon-pinstripe p-6 text-surface">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-accent-gold">
                Checkout & Seat Hold
              </p>
              <h1 className="mt-1 text-2xl font-bold">{eventTitle}</h1>
            </div>
            {status === "PENDING" ? (
              <div className="flex items-center gap-2 rounded-2xl bg-brand-maroon-dark px-4 py-2 font-mono text-lg font-bold text-accent-gold">
                <Clock className="h-5 w-5" />
                <span>
                  {mins}:{secs}
                </span>
              </div>
            ) : null}
          </div>
          <p className="mt-2 font-mono text-xs text-surface/80">
            Order #{order.id.slice(0, 8).toUpperCase()} · Ref:{" "}
            {order.paymentRef || "-"}
          </p>
        </div>

        <div className="space-y-5 p-6">
          {status === "PAID" ? (
            <div className="rounded-2xl border border-status-success/40 bg-status-success/10 p-5 text-center">
              <CheckCircle2 className="mx-auto h-10 w-10 text-status-success" />
              <h2 className="mt-2 text-lg font-bold text-status-success">
                Pembayaran Berhasil! E-Ticket QR Telah Terbit
              </h2>
              <p className="mt-1 text-sm text-text-secondary">
                Notifikasi E-Ticket telah dikirim ke {order.buyerEmail}.
              </p>
              <Link
                href="/my-tickets"
                className="mt-4 inline-flex min-h-11 items-center rounded-full bg-brand-maroon px-6 py-2.5 text-sm font-semibold text-surface hover:bg-brand-maroon-dark"
              >
                Buka My Tickets & QR Code
              </Link>
            </div>
          ) : status === "EXPIRED" || status === "CANCELLED" ? (
            <div className="rounded-2xl border border-status-error/40 bg-status-error/10 p-5 text-center">
              <XCircle className="mx-auto h-10 w-10 text-status-error" />
              <h2 className="mt-2 text-lg font-bold text-status-error">
                Pesanan Kadaluarsa / Dibatalkan
              </h2>
              <p className="mt-1 text-sm text-text-secondary">
                Kunci kursi telah dilepas kembali menjadi AVAILABLE.
              </p>
              <Link
                href={`/e/${eventSlug}`}
                className="mt-4 inline-flex min-h-11 items-center rounded-full bg-brand-maroon px-6 py-2.5 text-sm font-semibold text-surface hover:bg-brand-maroon-dark"
              >
                Kembali ke Halaman Event
              </Link>
            </div>
          ) : null}

          {error ? (
            <div
              role="alert"
              className="rounded-xl border border-status-error/30 bg-status-error/10 px-4 py-3 text-sm text-status-error"
            >
              {error}
            </div>
          ) : null}

          {infoMsg ? (
            <div
              role="status"
              className="rounded-xl border border-border-subtle bg-surface-alt px-4 py-3 text-xs font-medium text-text-primary"
            >
              {infoMsg}
            </div>
          ) : null}

          {/* Items */}
          <div className="space-y-2">
            <h2 className="text-sm font-semibold text-text-secondary">
              Rincian Kursi & Tiket
            </h2>
            <ul className="divide-y divide-border-subtle rounded-2xl border border-border-subtle bg-surface-alt">
              {items.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between px-4 py-3 text-sm"
                >
                  <div>
                    <p className="font-semibold text-text-primary">
                      {item.tierName} × {item.quantity}
                    </p>
                    {item.seatNumber ? (
                      <p className="font-mono text-xs text-brand-maroon">
                        Kursi {item.seatNumber}
                        {item.zoneName ? ` (${item.zoneName})` : ""}
                      </p>
                    ) : null}
                  </div>
                  <span className="font-mono font-semibold text-text-primary">
                    {formatIdr(item.unitPrice)}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          {/* Totals */}
          <div className="space-y-2 border-t border-border-subtle pt-4 text-sm">
            <div className="flex justify-between text-text-secondary">
              <span>Subtotal</span>
              <span className="font-mono">{formatIdr(order.subtotal)}</span>
            </div>
            {Number(order.discountAmount) > 0 ? (
              <div className="flex justify-between text-status-success">
                <span>Diskon Promo</span>
                <span className="font-mono">
                  -{formatIdr(order.discountAmount)}
                </span>
              </div>
            ) : null}
            <div className="flex justify-between text-text-secondary">
              <span>Biaya Layanan Platform</span>
              <span className="font-mono">{formatIdr(order.platformFee)}</span>
            </div>
            <div className="flex justify-between border-t border-border-subtle pt-3 text-base font-bold text-text-primary">
              <span>Total Pembayaran</span>
              <span className="font-mono text-brand-maroon">
                {formatIdr(order.totalAmount)}
              </span>
            </div>
          </div>

          {status === "PENDING" ? (
            <div className="space-y-3 rounded-2xl border border-border-subtle bg-surface-alt p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-text-secondary">
                <span className="inline-flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-brand-maroon" />
                  <span>
                    Payment Gateway:{" "}
                    {isMidtrans
                      ? `MIDTRANS SNAP (${midtransIsProduction ? "PRODUCTION" : "SANDBOX"})`
                      : "LOCAL SANDBOX SIMULATOR"}
                  </span>
                </span>
                {isMidtrans ? (
                  <span className="font-mono text-[11px] text-status-success">
                    {snapReady ? "Snap Siap" : "Memuat Snap..."}
                  </span>
                ) : null}
              </div>

              {isMidtrans ? (
                <>
                  <div className="flex flex-wrap gap-2.5">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={openMidtransSnap}
                      className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-brand-maroon px-5 py-3 text-sm font-bold text-surface transition-colors hover:bg-brand-maroon-dark disabled:opacity-50"
                    >
                      <CreditCard className="h-4 w-4" />
                      <span>Bayar dengan Midtrans Snap</span>
                    </button>

                    <button
                      type="button"
                      disabled={syncing || busy}
                      onClick={() => void syncMidtransStatus()}
                      className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-accent-gold px-4 py-3 text-xs font-bold text-text-primary transition-colors hover:brightness-95 disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`h-4 w-4 ${syncing ? "animate-spin" : ""}`}
                      />
                      <span>
                        {syncing ? "Mengecek..." : "Cek Status Pembayaran"}
                      </span>
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                    {order.paymentRedirectUrl ? (
                      <a
                        href={order.paymentRedirectUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex min-h-10 items-center gap-1.5 font-semibold text-brand-maroon hover:underline"
                      >
                        <span>Buka Halaman Pembayaran Midtrans</span>
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    ) : (
                      <span />
                    )}

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void cancelOrder()}
                      className="min-h-10 rounded-xl border border-border-subtle bg-surface px-3.5 font-semibold text-text-secondary hover:border-status-error hover:text-status-error disabled:opacity-50"
                    >
                      Batalkan & Lepas Kursi
                    </button>
                  </div>

                  {!midtransIsProduction ? (
                    <p className="rounded-xl border border-border-subtle bg-surface px-3 py-2 text-[11px] leading-relaxed text-text-secondary">
                      <strong className="text-text-primary">
                        Mode Sandbox Midtrans:
                      </strong>{" "}
                      Anda dapat menguji pembayaran dengan Virtual Account,
                      QRIS/GoPay (simulator.sandbox.midtrans.com), atau kartu
                      uji <span className="font-mono">4811111111111114</span>{" "}
                      (CVV <span className="font-mono">123</span>, OTP{" "}
                      <span className="font-mono">112233</span>).
                    </p>
                  ) : null}
                </>
              ) : (
                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void confirmLocalSandboxPay()}
                    className="min-h-12 flex-1 rounded-xl bg-brand-maroon px-5 py-3 text-sm font-bold text-surface transition-colors hover:bg-brand-maroon-dark disabled:opacity-50"
                  >
                    {busy ? "Memproses..." : "Bayar Sekarang (Simulasi Lunas)"}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void cancelOrder()}
                    className="min-h-12 rounded-xl border border-border-subtle bg-surface px-4 py-3 text-sm font-semibold text-text-secondary hover:border-status-error hover:text-status-error disabled:opacity-50"
                  >
                    Batalkan & Lepas Kursi
                  </button>
                </div>
              )}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
