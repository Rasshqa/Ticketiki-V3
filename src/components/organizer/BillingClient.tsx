"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, CheckCircle2 } from "lucide-react";
import { formatIdr } from "@/lib/format";

interface BillingPayload {
  organizer: {
    id: string;
    name: string;
    subscriptionTier: "STARTER" | "PRO" | "ENTERPRISE";
    commissionRate: string;
    kycStatus: string;
    payoutBankJson: {
      bankName: string;
      accountNumber: string;
      accountHolder: string;
    } | null;
  };
  plans: Array<{
    tier: "STARTER" | "PRO" | "ENTERPRISE";
    name: string;
    monthlyPriceIdr: number;
    commissionRate: number;
    maxStaffPerEvent: number;
    allowCustomDomain: boolean;
    allowAdvancedSeating: boolean;
    allowWhatsapp: boolean;
  }>;
  payouts: Array<{
    id: string;
    netAmount: string;
    grossSales: string;
    platformCommission: string;
    refundsTotal: string;
    status: string;
    disbursementRef: string | null;
    createdAt: string;
  }>;
  escrow: {
    grossSales: number;
    totalCommission: number;
    refundsTotal: number;
    alreadyDisbursedOrPending: number;
    availableEscrow: number;
  };
}

export function BillingClient() {
  const [data, setData] = useState<BillingPayload | null>(null);
  const [bankName, setBankName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [accountHolder, setAccountHolder] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function load() {
    const res = await fetch("/api/organizer/billing", { cache: "no-store" });
    if (res.ok) {
      const payload = (await res.json()) as BillingPayload;
      setData(payload);
      if (payload.organizer.payoutBankJson) {
        setBankName(payload.organizer.payoutBankJson.bankName);
        setAccountNumber(payload.organizer.payoutBankJson.accountNumber);
        setAccountHolder(payload.organizer.payoutBankJson.accountHolder);
      }
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function runAction(body: Record<string, unknown>, successText: string) {
    setBusy(true);
    setMsg(null);
    setErr(null);
    try {
      const res = await fetch("/api/organizer/billing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!res.ok) {
        setErr(json.error || "Operasi gagal.");
        return;
      }
      setMsg(successText);
      await load();
    } finally {
      setBusy(false);
    }
  }

  if (!data) {
    return (
      <div className="rounded-3xl border border-border-subtle bg-surface p-8 text-sm text-text-secondary">
        Memuat informasi langganan & escrow payout...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/organizer"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-text-secondary hover:text-brand-maroon"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Kembali ke Organizer Studio
        </Link>
        <h1 className="mt-1 text-2xl font-bold text-text-primary">
          Langganan SaaS & Escrow Payout
        </h1>
      </div>

      {msg ? (
        <div className="rounded-xl border border-status-success/30 bg-status-success/10 px-4 py-3 text-sm text-status-success">
          {msg}
        </div>
      ) : null}
      {err ? (
        <div className="rounded-xl border border-status-error/30 bg-status-error/10 px-4 py-3 text-sm text-status-error">
          {err}
        </div>
      ) : null}

      {/* Escrow Summary */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
        <div className="rounded-2xl border border-border-subtle bg-surface p-4">
          <p className="text-xs text-text-secondary">Total Penjualan Bersih</p>
          <p className="mt-1 font-mono text-lg font-bold text-text-primary">
            {formatIdr(data.escrow.grossSales)}
          </p>
        </div>
        <div className="rounded-2xl border border-border-subtle bg-surface p-4">
          <p className="text-xs text-text-secondary">Total Refund</p>
          <p className="mt-1 font-mono text-lg font-bold text-status-error">
            {formatIdr(data.escrow.refundsTotal)}
          </p>
        </div>
        <div className="rounded-2xl border border-border-subtle bg-surface p-4">
          <p className="text-xs text-text-secondary">Escrow Siap Dicairkan</p>
          <p className="mt-1 font-mono text-lg font-bold text-status-success">
            {formatIdr(data.escrow.availableEscrow)}
          </p>
        </div>
        <div className="flex items-center justify-center rounded-2xl border border-border-subtle bg-surface p-4">
          <button
            type="button"
            disabled={busy || data.escrow.availableEscrow <= 0}
            onClick={() =>
              void runAction(
                { action: "REQUEST_PAYOUT" },
                "Permintaan payout telah dikirim ke antrean Super Admin."
              )
            }
            className="min-h-11 w-full rounded-xl bg-brand-maroon px-4 text-xs font-bold text-surface hover:bg-brand-maroon-dark disabled:opacity-50"
          >
            Ajukan Pencairan Escrow
          </button>
        </div>
      </div>

      {/* Plans */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {data.plans.map((p) => {
          const active = data.organizer.subscriptionTier === p.tier;
          return (
            <div
              key={p.tier}
              className={`rounded-2xl border p-5 ${
                active
                  ? "border-brand-maroon bg-surface shadow-warm-sm"
                  : "border-border-subtle bg-surface"
              }`}
            >
              <div className="flex items-center justify-between">
                <h2 className="font-bold text-text-primary">{p.name}</h2>
                {active ? (
                  <span className="inline-flex items-center gap-1 rounded-md bg-status-success/15 px-2 py-0.5 text-[11px] font-bold text-status-success">
                    <CheckCircle2 className="h-3 w-3" /> Aktif
                  </span>
                ) : null}
              </div>
              <p className="mt-2 font-mono text-xl font-bold text-brand-maroon">
                {p.monthlyPriceIdr === 0
                  ? "Rp 0 / bln"
                  : `${formatIdr(p.monthlyPriceIdr)} / bln`}
              </p>
              <p className="mt-1 text-xs text-text-secondary">
                Komisi {p.commissionRate}% · Maks {p.maxStaffPerEvent} staf/event
              </p>
              <button
                type="button"
                disabled={busy || active}
                onClick={() =>
                  void runAction(
                    { action: "CHANGE_PLAN", tier: p.tier, billingCycle: "MONTHLY" },
                    `Paket langganan berhasil diperbarui ke ${p.name}.`
                  )
                }
                className="mt-4 min-h-10 w-full rounded-xl border border-brand-maroon bg-surface-alt text-xs font-bold text-brand-maroon hover:bg-brand-maroon hover:text-surface disabled:opacity-40"
              >
                {active ? "Paket Aktif" : `Aktifkan ${p.name}`}
              </button>
            </div>
          );
        })}
      </div>

      {/* Bank Form & Payout History */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runAction(
              {
                action: "UPDATE_BANK",
                bank: { bankName, accountNumber, accountHolder },
              },
              "Rekening bank payout berhasil disimpan."
            );
          }}
          className="space-y-3 rounded-3xl border border-border-subtle bg-surface p-5 text-xs"
        >
          <h2 className="text-base font-bold text-text-primary">
            Rekening Pencairan Dana (Payout)
          </h2>
          <input
            required
            placeholder="Nama Bank (mis. BCA / Mandiri)"
            value={bankName}
            onChange={(e) => setBankName(e.target.value)}
            className="min-h-11 w-full rounded-xl border border-border-subtle bg-surface-alt px-3 text-sm"
          />
          <input
            required
            placeholder="Nomor Rekening"
            value={accountNumber}
            onChange={(e) => setAccountNumber(e.target.value)}
            className="min-h-11 w-full rounded-xl border border-border-subtle bg-surface-alt px-3 font-mono text-sm"
          />
          <input
            required
            placeholder="Nama Pemilik Rekening"
            value={accountHolder}
            onChange={(e) => setAccountHolder(e.target.value)}
            className="min-h-11 w-full rounded-xl border border-border-subtle bg-surface-alt px-3 text-sm"
          />
          <button
            type="submit"
            disabled={busy}
            className="min-h-11 rounded-xl bg-brand-maroon px-5 font-bold text-surface hover:bg-brand-maroon-dark"
          >
            Simpan Rekening
          </button>
        </form>

        <div className="space-y-3 rounded-3xl border border-border-subtle bg-surface p-5">
          <h2 className="text-base font-bold text-text-primary">
            Riwayat Payout ({data.payouts.length})
          </h2>
          {data.payouts.length === 0 ? (
            <p className="text-xs text-text-secondary">
              Belum ada pengajuan pencairan dana.
            </p>
          ) : (
            <ul className="space-y-2 text-xs">
              {data.payouts.map((p) => (
                <li
                  key={p.id}
                  className="flex items-center justify-between rounded-xl bg-surface-alt px-4 py-3"
                >
                  <div>
                    <p className="font-mono font-bold text-text-primary">
                      {formatIdr(p.netAmount)}
                    </p>
                    <p className="text-text-secondary">
                      {new Date(p.createdAt).toLocaleDateString("id-ID")} · Ref:{" "}
                      {p.disbursementRef || "-"}
                    </p>
                  </div>
                  <span className="rounded-md bg-surface px-2.5 py-1 font-mono font-bold text-brand-maroon">
                    {p.status}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
