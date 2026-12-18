"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Calendar, MapPin, Copy, Check, RotateCcw } from "lucide-react";
import { formatEventDateTime, formatIdr } from "@/lib/format";
import type { RefundPolicy } from "@/db/schema";

interface TicketItem {
  ticket: {
    id: string;
    attendeeName: string;
    attendeeEmail: string;
    qrPayload: string;
    status: string;
    checkedInAt: string | null;
  };
  event: {
    id: string;
    title: string;
    slug: string;
    venueName: string | null;
    city: string | null;
    startAt: string;
    refundPolicyJson: RefundPolicy;
  };
  tier: {
    name: string;
    price: string;
    colorHex: string;
  };
  seat: {
    seatNumber: string | null;
    zoneName: string | null;
  } | null;
  qrDataUrl: string;
  refundRequest: {
    id: string;
    status: string;
    amount: string;
    reason: string | null;
  } | null;
}

export function MyTicketsClient() {
  const [tickets, setTickets] = useState<TicketItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [refundTarget, setRefundTarget] = useState<TicketItem | null>(null);
  const [reason, setReason] = useState("");
  const [refundMsg, setRefundMsg] = useState<string | null>(null);
  const [refundErr, setRefundErr] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function loadTickets() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/tickets/my", { cache: "no-store" });
      if (!res.ok) throw new Error("Gagal memuat tiket Anda.");
      const data = (await res.json()) as { tickets: TicketItem[] };
      setTickets(data.tickets);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Terjadi kesalahan.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadTickets();
  }, []);

  async function copyQrPayload(id: string, payload: string) {
    await navigator.clipboard.writeText(payload);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  }

  async function submitRefund(e: React.FormEvent) {
    e.preventDefault();
    if (!refundTarget) return;
    setSubmitting(true);
    setRefundErr(null);
    setRefundMsg(null);
    try {
      const res = await fetch("/api/refunds", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ticketId: refundTarget.ticket.id,
          reason,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setRefundErr(data.error || "Gagal mengajukan refund.");
        return;
      }
      setRefundMsg(
        "Pengajuan refund terkirim! Organizer atau Event Ops akan meninjau permintaan Anda."
      );
      setReason("");
      await loadTickets();
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Memuat E-Ticket">
        {[0, 1].map((i) => (
          <div
            key={i}
            className="h-48 animate-pulse rounded-3xl border border-border-subtle bg-surface"
          />
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div
        role="alert"
        className="rounded-2xl border border-status-error/30 bg-surface p-8 text-center"
      >
        <p className="font-semibold text-status-error">{error}</p>
        <button
          type="button"
          onClick={() => void loadTickets()}
          className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand-maroon px-5 text-sm font-semibold text-surface"
        >
          <RotateCcw className="h-4 w-4" />
          Muat Ulang
        </button>
      </div>
    );
  }

  if (tickets.length === 0) {
    return (
      <div className="rounded-3xl border border-border-subtle bg-surface p-10 text-center">
        <h2 className="text-lg font-bold text-text-primary">
          Belum ada E-Ticket di akun Anda
        </h2>
        <p className="mt-1 text-sm text-text-secondary">
          Jelajahi konser, seminar, dan pameran di Ticketiki untuk memesan kursi
          pertama Anda.
        </p>
        <Link
          href="/"
          className="mt-5 inline-flex min-h-11 items-center rounded-full bg-brand-maroon px-6 py-2.5 text-sm font-semibold text-surface hover:bg-brand-maroon-dark"
        >
          Jelajahi Event
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {tickets.map((item) => {
        const isValid = item.ticket.status === "VALID";
        const canRefund =
          isValid &&
          item.event.refundPolicyJson?.allowed &&
          !item.refundRequest;

        return (
          <article
            key={item.ticket.id}
            className="overflow-hidden rounded-3xl border border-border-subtle bg-surface shadow-warm-sm"
          >
            {/* Maroon Pinstripe E-Ticket Header (UI/UX Design Brief) */}
            <div className="bg-maroon-pinstripe flex flex-wrap items-center justify-between gap-3 px-6 py-4 text-surface">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-accent-gold">
                  {item.tier.name}
                </p>
                <h2 className="text-lg font-bold">{item.event.title}</h2>
              </div>
              <span
                className={`rounded-full px-3 py-1 font-mono text-xs font-bold ${
                  item.ticket.status === "VALID"
                    ? "bg-status-success text-surface"
                    : item.ticket.status === "CHECKED_IN"
                      ? "bg-accent-gold text-text-primary"
                      : "bg-status-error text-surface"
                }`}
              >
                {item.ticket.status}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-6 p-6 md:grid-cols-[1fr_210px]">
              <div className="space-y-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <p className="text-xs text-text-secondary">Pemegang Tiket</p>
                    <p className="font-semibold text-text-primary">
                      {item.ticket.attendeeName}
                    </p>
                    <p className="text-xs text-text-secondary">
                      {item.ticket.attendeeEmail}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-text-secondary">Nomor Kursi / Zona</p>
                    <p className="font-mono text-base font-bold text-brand-maroon">
                      {item.seat?.seatNumber
                        ? `${item.seat.seatNumber} (${item.seat.zoneName || "Seated"})`
                        : "General Admission"}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-4 text-sm text-text-secondary">
                  <span className="inline-flex items-center gap-1.5">
                    <Calendar className="h-4 w-4 text-brand-maroon" />
                    {formatEventDateTime(item.event.startAt)}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="h-4 w-4 text-brand-maroon" />
                    {item.event.venueName}, {item.event.city}
                  </span>
                </div>

                <div className="rounded-xl border border-border-subtle bg-surface-alt p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-text-secondary">
                      HMAC Signed QR Token (untuk Web Scanner)
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        void copyQrPayload(item.ticket.id, item.ticket.qrPayload)
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-border-subtle bg-surface px-2.5 py-1 text-xs font-semibold text-text-primary hover:border-brand-maroon"
                    >
                      {copiedId === item.ticket.id ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-status-success" />
                          Tersalin
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          Salin Kode
                        </>
                      )}
                    </button>
                  </div>
                  <p className="mt-1 break-all font-mono text-xs text-text-primary">
                    {item.ticket.qrPayload}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  {item.refundRequest ? (
                    <span className="rounded-xl bg-surface-alt px-3 py-1.5 text-xs font-semibold text-text-primary">
                      Refund: {item.refundRequest.status} (
                      {formatIdr(item.refundRequest.amount)})
                    </span>
                  ) : canRefund ? (
                    <button
                      type="button"
                      onClick={() => {
                        setRefundTarget(item);
                        setRefundErr(null);
                        setRefundMsg(null);
                      }}
                      className="min-h-10 rounded-xl border border-brand-maroon px-4 py-2 text-xs font-semibold text-brand-maroon hover:bg-brand-maroon hover:text-surface"
                    >
                      Ajukan Refund
                    </button>
                  ) : null}

                  <Link
                    href={`/e/${item.event.slug}`}
                    className="text-xs font-semibold text-text-secondary underline hover:text-brand-maroon"
                  >
                    Halaman Event
                  </Link>
                </div>
              </div>

              <div className="flex flex-col items-center justify-center rounded-2xl border border-border-subtle bg-surface-alt p-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={item.qrDataUrl}
                  alt={`QR Code untuk ${item.event.title}`}
                  className="h-44 w-44 rounded-xl"
                />
                <p className="mt-2 font-mono text-[11px] text-text-secondary">
                  Tunjukkan di Gate Hari-H
                </p>
              </div>
            </div>
          </article>
        );
      })}

      {/* Refund Request Modal */}
      {refundTarget ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Ajukan Refund Tiket"
          className="fixed inset-0 z-50 flex items-center justify-center bg-text-primary/50 p-4"
        >
          <div className="w-full max-w-md rounded-3xl border border-border-subtle bg-surface p-6 shadow-warm-md">
            <h3 className="text-lg font-bold text-text-primary">
              Ajukan Refund: {refundTarget.event.title}
            </h3>
            <p className="mt-1 text-xs text-text-secondary">
              {refundTarget.event.refundPolicyJson?.notes ||
                "Nilai refund dihitung pro-rata dari harga bersih tiket (tidak termasuk biaya platform)."}
            </p>

            {refundErr ? (
              <div className="mt-3 rounded-xl bg-status-error/10 p-3 text-xs text-status-error">
                {refundErr}
              </div>
            ) : null}
            {refundMsg ? (
              <div className="mt-3 rounded-xl bg-status-success/10 p-3 text-xs text-status-success">
                {refundMsg}
              </div>
            ) : null}

            <form onSubmit={submitRefund} className="mt-4 space-y-3">
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-text-secondary">
                  Alasan Pengajuan Refund
                </span>
                <textarea
                  required
                  minLength={5}
                  rows={3}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Jelaskan alasan pembatalan kehadiran..."
                  className="w-full rounded-xl border border-border-subtle bg-surface-alt p-3 text-sm text-text-primary"
                />
              </label>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRefundTarget(null)}
                  className="min-h-11 rounded-xl border border-border-subtle bg-surface-alt px-4 text-sm font-semibold text-text-primary"
                >
                  Tutup
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-11 rounded-xl bg-brand-maroon px-5 text-sm font-semibold text-surface hover:bg-brand-maroon-dark disabled:opacity-50"
                >
                  {submitting ? "Mengirim..." : "Kirim Pengajuan"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
