"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, XCircle, Globe, Mail, RefreshCw } from "lucide-react";
import { formatIdr } from "@/lib/format";

interface AdminOverview {
  stats: {
    organizerCount: number;
    pendingKycCount: number;
    eventCount: number;
    paidOrderCount: number;
    totalGmv: number;
    totalCommission: number;
  };
  organizers: Array<{
    organizer: {
      id: string;
      name: string;
      slug: string;
      subscriptionTier: string;
      commissionRate: string;
      kycStatus: string;
    };
    ownerName: string;
    ownerEmail: string;
  }>;
  domains: Array<{
    domain: {
      id: string;
      hostname: string;
      isCustom: boolean;
      dnsVerified: boolean;
      sslStatus: string;
    };
    organizerName: string;
    eventTitle: string | null;
  }>;
  payouts: Array<{
    payout: {
      id: string;
      netAmount: string;
      grossSales: string;
      platformCommission: string;
      refundsTotal: string;
      status: string;
      disbursementRef: string | null;
    };
    organizerName: string;
  }>;
  notifications: Array<{
    id: string;
    channel: string;
    recipient: string;
    subject: string | null;
    body: string;
    provider: string;
    createdAt: string;
  }>;
}

export function SuperAdminClient() {
  const [data, setData] = useState<AdminOverview | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [cronResult, setCronResult] = useState<string | null>(null);

  async function load() {
    const res = await fetch("/api/admin/overview", { cache: "no-store" });
    if (res.ok) setData(await res.json());
  }

  useEffect(() => {
    void load();
  }, []);

  async function updateOrganizer(
    id: string,
    patch: { kycStatus?: string; subscriptionTier?: string; commissionRate?: number }
  ) {
    const res = await fetch(`/api/admin/organizers/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (res.ok) {
      setMsg("Status Organizer diperbarui.");
      await load();
    }
  }

  async function verifyDomain(id: string) {
    const res = await fetch(`/api/admin/domains/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dnsVerified: true, sslStatus: "ACTIVE" }),
    });
    if (res.ok) {
      setMsg("DNS Custom Domain diverifikasi & SSL diaktifkan.");
      await load();
    }
  }

  async function updatePayout(
    payoutId: string,
    status: "APPROVED" | "DISBURSED" | "REJECTED"
  ) {
    const res = await fetch("/api/admin/payouts", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ payoutId, status }),
    });
    if (res.ok) {
      setMsg(`Payout diubah menjadi ${status}.`);
      await load();
    }
  }

  async function triggerSeatReleaseCron() {
    const res = await fetch("/api/cron/release-seats", { method: "POST" });
    if (res.ok) {
      const json = await res.json();
      setCronResult(
        `Cron selesai: ${json.releasedOrders} order expired, ${json.releasedSeats} kursi dilepas, ${json.notifiedWaitlists} waitlist diberitahu.`
      );
      await load();
    }
  }

  if (!data) {
    return (
      <div className="rounded-3xl border border-border-subtle bg-surface p-8 text-sm text-text-secondary">
        Memuat Panel Super Admin...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="bg-maroon-pinstripe flex flex-wrap items-center justify-between gap-4 rounded-3xl p-6 text-surface">
        <div>
          <p className="font-mono text-xs font-bold uppercase tracking-wider text-accent-gold">
            Super Admin Platform Control
          </p>
          <h1 className="mt-1 text-2xl font-bold">
            Manajemen Tenant, KYC, Domain & Payout
          </h1>
        </div>
        <button
          type="button"
          onClick={() => void triggerSeatReleaseCron()}
          className="inline-flex min-h-11 items-center gap-2 rounded-full bg-accent-gold px-5 text-xs font-bold text-text-primary hover:brightness-95"
        >
          <RefreshCw className="h-4 w-4" />
          Jalankan Cron Pelepas Kursi
        </button>
      </div>

      {msg ? (
        <div className="rounded-xl border border-status-success/30 bg-status-success/10 px-4 py-3 text-sm text-status-success">
          {msg}
        </div>
      ) : null}
      {cronResult ? (
        <div className="rounded-xl border border-border-subtle bg-surface px-4 py-3 font-mono text-xs text-text-primary">
          {cronResult}
        </div>
      ) : null}

      {/* Platform KPI */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-border-subtle bg-surface p-4">
          <p className="text-xs text-text-secondary">Total Organizer</p>
          <p className="mt-1 font-mono text-xl font-bold text-text-primary">
            {data.stats.organizerCount} ({data.stats.pendingKycCount} KYC Pending)
          </p>
        </div>
        <div className="rounded-2xl border border-border-subtle bg-surface p-4">
          <p className="text-xs text-text-secondary">GMV Transaksi Lunas</p>
          <p className="mt-1 font-mono text-xl font-bold text-brand-maroon">
            {formatIdr(data.stats.totalGmv)}
          </p>
        </div>
        <div className="rounded-2xl border border-border-subtle bg-surface p-4">
          <p className="text-xs text-text-secondary">Komisi Platform</p>
          <p className="mt-1 font-mono text-xl font-bold text-status-success">
            {formatIdr(data.stats.totalCommission)}
          </p>
        </div>
        <div className="rounded-2xl border border-border-subtle bg-surface p-4">
          <p className="text-xs text-text-secondary">Event / Order Lunas</p>
          <p className="mt-1 font-mono text-xl font-bold text-text-primary">
            {data.stats.eventCount} / {data.stats.paidOrderCount}
          </p>
        </div>
      </div>

      {/* Organizer KYC & Commission Table */}
      <section className="overflow-x-auto rounded-3xl border border-border-subtle bg-surface p-5">
        <h2 className="mb-4 text-base font-bold text-text-primary">
          Verifikasi KYC & Langganan Organizer
        </h2>
        <table className="w-full min-w-[700px] text-left text-xs">
          <thead className="border-b border-border-subtle text-text-secondary">
            <tr>
              <th className="py-2.5 pr-4">Organizer</th>
              <th className="py-2.5 pr-4">Paket / Komisi</th>
              <th className="py-2.5 pr-4">KYC Status</th>
              <th className="py-2.5">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border-subtle">
            {data.organizers.map((row) => (
              <tr key={row.organizer.id}>
                <td className="py-3 pr-4">
                  <p className="font-bold text-text-primary">
                    {row.organizer.name}
                  </p>
                  <p className="text-text-secondary">
                    {row.ownerName} ({row.ownerEmail})
                  </p>
                </td>
                <td className="py-3 pr-4 font-mono">
                  {row.organizer.subscriptionTier} · {row.organizer.commissionRate}%
                </td>
                <td className="py-3 pr-4">
                  <span
                    className={`rounded-md px-2 py-0.5 font-mono font-bold ${
                      row.organizer.kycStatus === "APPROVED"
                        ? "bg-status-success/15 text-status-success"
                        : row.organizer.kycStatus === "PENDING"
                          ? "bg-accent-gold/25 text-text-primary"
                          : "bg-status-error/15 text-status-error"
                    }`}
                  >
                    {row.organizer.kycStatus}
                  </span>
                </td>
                <td className="py-3">
                  <div className="flex flex-wrap gap-1.5">
                    {row.organizer.kycStatus !== "APPROVED" ? (
                      <button
                        type="button"
                        onClick={() =>
                          void updateOrganizer(row.organizer.id, {
                            kycStatus: "APPROVED",
                          })
                        }
                        className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-status-success px-2.5 font-bold text-surface"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Approve KYC
                      </button>
                    ) : null}
                    {row.organizer.kycStatus !== "SUSPENDED" ? (
                      <button
                        type="button"
                        onClick={() =>
                          void updateOrganizer(row.organizer.id, {
                            kycStatus: "SUSPENDED",
                          })
                        }
                        className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-status-error/40 px-2.5 font-semibold text-status-error"
                      >
                        <XCircle className="h-3.5 w-3.5" /> Suspend
                      </button>
                    ) : null}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {/* Payouts & Custom Domains */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="space-y-3 rounded-3xl border border-border-subtle bg-surface p-5">
          <h2 className="text-base font-bold text-text-primary">
            Pencairan Dana (Payout Disbursement)
          </h2>
          {data.payouts.length === 0 ? (
            <p className="text-xs text-text-secondary">
              Belum ada permintaan payout dari Organizer.
            </p>
          ) : (
            <ul className="space-y-2.5 text-xs">
              {data.payouts.map((row) => (
                <li
                  key={row.payout.id}
                  className="rounded-2xl border border-border-subtle bg-surface-alt p-4"
                >
                  <div className="flex items-center justify-between">
                    <p className="font-bold text-text-primary">
                      {row.organizerName}
                    </p>
                    <span className="font-mono font-bold text-brand-maroon">
                      {row.payout.status}
                    </span>
                  </div>
                  <p className="mt-1 font-mono text-sm font-bold text-text-primary">
                    Net: {formatIdr(row.payout.netAmount)}
                  </p>
                  <p className="text-text-secondary">
                    Gross: {formatIdr(row.payout.grossSales)} · Refund:{" "}
                    {formatIdr(row.payout.refundsTotal)}
                  </p>
                  {row.payout.status === "PENDING" ? (
                    <div className="mt-2.5 flex gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          void updatePayout(row.payout.id, "DISBURSED")
                        }
                        className="min-h-9 rounded-lg bg-status-success px-3 font-bold text-surface"
                      >
                        Setujui & Cairkan
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void updatePayout(row.payout.id, "REJECTED")
                        }
                        className="min-h-9 rounded-lg border border-status-error/40 px-3 font-semibold text-status-error"
                      >
                        Tolak
                      </button>
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="space-y-3 rounded-3xl border border-border-subtle bg-surface p-5">
          <h2 className="text-base font-bold text-text-primary">
            Verifikasi DNS Custom Domain
          </h2>
          <ul className="space-y-2 text-xs">
            {data.domains.map((row) => (
              <li
                key={row.domain.id}
                className="flex items-center justify-between gap-2 rounded-2xl border border-border-subtle bg-surface-alt p-3.5"
              >
                <div>
                  <p className="flex items-center gap-1.5 font-mono font-bold text-text-primary">
                    <Globe className="h-3.5 w-3.5 text-brand-maroon" />
                    {row.domain.hostname}
                  </p>
                  <p className="text-text-secondary">
                    {row.organizerName} · SSL: {row.domain.sslStatus}
                  </p>
                </div>
                {!row.domain.dnsVerified ? (
                  <button
                    type="button"
                    onClick={() => void verifyDomain(row.domain.id)}
                    className="min-h-9 rounded-lg bg-brand-maroon px-3 font-bold text-surface"
                  >
                    Verifikasi DNS & SSL
                  </button>
                ) : (
                  <span className="font-mono font-bold text-status-success">
                    LIVE
                  </span>
                )}
              </li>
            ))}
          </ul>
        </section>
      </div>

      {/* Email & WhatsApp Outbox Viewer (Sandbox Adapter Inspection) */}
      <section className="space-y-3 rounded-3xl border border-border-subtle bg-surface p-5">
        <h2 className="flex items-center gap-2 text-base font-bold text-text-primary">
          <Mail className="h-4 w-4 text-brand-maroon" />
          Log Notifikasi Email & WhatsApp Terbaru ({data.notifications.length})
        </h2>
        <div className="max-h-72 space-y-2 overflow-y-auto text-xs">
          {data.notifications.map((n) => (
            <div
              key={n.id}
              className="rounded-xl border border-border-subtle bg-surface-alt p-3"
            >
              <div className="flex items-center justify-between">
                <span className="font-mono font-bold text-brand-maroon">
                  [{n.channel}] → {n.recipient}
                </span>
                <span className="font-mono text-[10px] text-text-secondary">
                  {new Date(n.createdAt).toLocaleString("id-ID")}
                </span>
              </div>
              {n.subject ? (
                <p className="mt-0.5 font-semibold text-text-primary">
                  {n.subject}
                </p>
              ) : null}
              <p className="mt-0.5 text-text-secondary">{n.body}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
