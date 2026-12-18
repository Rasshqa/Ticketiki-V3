"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Globe, Plus, Trash2, CheckCircle2, Clock, ArrowLeft } from "lucide-react";

interface DomainRow {
  domain: {
    id: string;
    hostname: string;
    isCustom: boolean;
    dnsVerified: boolean;
    verificationToken: string | null;
    sslStatus: string;
  };
  eventTitle: string | null;
}

export function DomainsClient({
  orgEvents,
}: {
  orgEvents: Array<{ id: string; title: string }>;
}) {
  const [domains, setDomains] = useState<DomainRow[]>([]);
  const [allowCustom, setAllowCustom] = useState(false);
  const [hostname, setHostname] = useState("");
  const [eventId, setEventId] = useState(orgEvents[0]?.id ?? "");
  const [isCustom, setIsCustom] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function load() {
    const res = await fetch("/api/organizer/domains", { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      setDomains(data.domains);
      setAllowCustom(Boolean(data.plan?.allowCustomDomain));
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    const res = await fetch("/api/organizer/domains", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        hostname,
        eventId: eventId || null,
        isCustom,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Gagal menambahkan domain.");
      return;
    }
    setHostname("");
    setSuccess("Domain ditambahkan. Arahkan CNAME ke cname.ticketiki.com lalu tunggu verifikasi DNS.");
    await load();
  }

  async function handleDelete(id: string) {
    await fetch(`/api/organizer/domains?domainId=${id}`, { method: "DELETE" });
    await load();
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
          Subdomain & Custom Domain
        </h1>
        <p className="mt-1 text-sm text-text-secondary">
          Arahkan subdomain (`slug.localhost:3000`) atau custom domain Anda langsung ke halaman event kustom.
        </p>
      </div>

      {error ? (
        <div className="rounded-xl border border-status-error/30 bg-status-error/10 px-4 py-3 text-sm text-status-error">
          {error}
        </div>
      ) : null}
      {success ? (
        <div className="rounded-xl border border-status-success/30 bg-status-success/10 px-4 py-3 text-sm text-status-success">
          {success}
        </div>
      ) : null}

      <form
        onSubmit={handleAdd}
        className="grid grid-cols-1 gap-3 rounded-3xl border border-border-subtle bg-surface p-5 md:grid-cols-4"
      >
        <input
          required
          value={hostname}
          onChange={(e) => setHostname(e.target.value.toLowerCase())}
          placeholder={isCustom ? "eventanda.id" : "konserku.localhost"}
          className="min-h-11 rounded-xl border border-border-subtle bg-surface-alt px-3 font-mono text-sm"
        />
        <select
          value={eventId}
          onChange={(e) => setEventId(e.target.value)}
          className="min-h-11 rounded-xl border border-border-subtle bg-surface-alt px-3 text-sm"
        >
          <option value="">Event Utama Tenant</option>
          {orgEvents.map((ev) => (
            <option key={ev.id} value={ev.id}>
              {ev.title}
            </option>
          ))}
        </select>
        <select
          value={isCustom ? "custom" : "sub"}
          onChange={(e) => setIsCustom(e.target.value === "custom")}
          className="min-h-11 rounded-xl border border-border-subtle bg-surface-alt px-3 text-sm"
        >
          <option value="sub">Subdomain Gratis</option>
          <option value="custom" disabled={!allowCustom}>
            Custom Domain {!allowCustom ? "(Butuh Pro)" : ""}
          </option>
        </select>
        <button
          type="submit"
          className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-brand-maroon px-4 text-sm font-bold text-surface hover:bg-brand-maroon-dark"
        >
          <Plus className="h-4 w-4" /> Tambah Domain
        </button>
      </form>

      <div className="space-y-3">
        {domains.map((row) => (
          <div
            key={row.domain.id}
            className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border-subtle bg-surface p-5"
          >
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Globe className="h-4 w-4 text-brand-maroon" />
                <span className="font-mono text-base font-bold text-text-primary">
                  {row.domain.hostname}
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-mono text-[11px] font-bold ${
                    row.domain.dnsVerified
                      ? "bg-status-success/15 text-status-success"
                      : "bg-accent-gold/25 text-text-primary"
                  }`}
                >
                  {row.domain.dnsVerified ? (
                    <CheckCircle2 className="h-3 w-3" />
                  ) : (
                    <Clock className="h-3 w-3" />
                  )}
                  DNS: {row.domain.dnsVerified ? "VERIFIED" : "PENDING"} · SSL:{" "}
                  {row.domain.sslStatus}
                </span>
              </div>
              <p className="text-xs text-text-secondary">
                Target Event: {row.eventTitle || "Default Tenant Event"}
              </p>
              {row.domain.isCustom && !row.domain.dnsVerified ? (
                <p className="rounded-lg bg-surface-alt px-3 py-1.5 font-mono text-[11px] text-text-primary">
                  Instruksi CNAME: <strong>{row.domain.hostname}</strong> →{" "}
                  <strong>cname.ticketiki.com</strong> · TXT:{" "}
                  {row.domain.verificationToken}
                </p>
              ) : null}
            </div>
            <button
              type="button"
              onClick={() => void handleDelete(row.domain.id)}
              aria-label={`Hapus domain ${row.domain.hostname}`}
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-border-subtle text-status-error hover:bg-status-error/10"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
