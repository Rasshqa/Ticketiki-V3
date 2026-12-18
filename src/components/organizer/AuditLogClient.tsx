"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

interface AuditRow {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  metadata: Record<string, unknown> | null;
  ipAddress: string | null;
  createdAt: string;
  actorName: string;
  actorEmail: string;
  eventTitle: string | null;
}

export function AuditLogClient() {
  const [logs, setLogs] = useState<AuditRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionFilter, setActionFilter] = useState("ALL");

  useEffect(() => {
    async function load() {
      setLoading(true);
      try {
        const params = new URLSearchParams();
        if (actionFilter !== "ALL") params.set("action", actionFilter);
        const res = await fetch(`/api/organizer/audit-logs?${params.toString()}`, {
          cache: "no-store",
        });
        if (res.ok) {
          const data = await res.json();
          setLogs(data.logs);
        }
      } finally {
        setLoading(false);
      }
    }
    void load();
  }, [actionFilter]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            href="/organizer"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-text-secondary hover:text-brand-maroon"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Kembali ke Organizer Studio
          </Link>
          <h1 className="mt-1 text-2xl font-bold text-text-primary">
            Immutable Audit Log Panitia & Tenant
          </h1>
          <p className="mt-1 text-sm text-text-secondary">
            Mencatat aktor, aksi, entitas, metadata, dan waktu presisi setiap operasi sensitif tenant Anda.
          </p>
        </div>

        <select
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value)}
          className="min-h-11 rounded-xl border border-border-subtle bg-surface px-3 text-sm"
        >
          <option value="ALL">Semua Aksi</option>
          <option value="TICKET_CHECK_IN">TICKET_CHECK_IN</option>
          <option value="TICKET_CHECK_OUT">TICKET_CHECK_OUT</option>
          <option value="TICKET_SCAN_DUPLICATE">TICKET_SCAN_DUPLICATE</option>
          <option value="REFUND_APPROVED">REFUND_APPROVED</option>
          <option value="STAFF_CREATED">STAFF_CREATED</option>
          <option value="BOX_OFFICE_OTS_SALE">BOX_OFFICE_OTS_SALE</option>
        </select>
      </div>

      <div className="overflow-x-auto rounded-3xl border border-border-subtle bg-surface">
        {loading ? (
          <p className="p-6 text-sm text-text-secondary">Memuat audit log...</p>
        ) : logs.length === 0 ? (
          <p className="p-6 text-sm text-text-secondary">
            Belum ada catatan audit untuk filter ini.
          </p>
        ) : (
          <table className="w-full min-w-[720px] text-left text-xs">
            <thead className="border-b border-border-subtle bg-surface-alt text-text-secondary">
              <tr>
                <th className="px-4 py-3 font-semibold">Waktu</th>
                <th className="px-4 py-3 font-semibold">Aktor</th>
                <th className="px-4 py-3 font-semibold">Aksi</th>
                <th className="px-4 py-3 font-semibold">Event</th>
                <th className="px-4 py-3 font-semibold">Metadata</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle">
              {logs.map((row) => (
                <tr key={row.id}>
                  <td className="whitespace-nowrap px-4 py-3 font-mono text-text-secondary">
                    {new Date(row.createdAt).toLocaleString("id-ID")}
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-semibold text-text-primary">
                      {row.actorName}
                    </p>
                    <p className="text-text-secondary">{row.actorEmail}</p>
                  </td>
                  <td className="px-4 py-3">
                    <span className="rounded-md bg-brand-maroon/10 px-2 py-0.5 font-mono font-bold text-brand-maroon">
                      {row.action}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-text-primary">
                    {row.eventTitle || "-"}
                  </td>
                  <td className="max-w-xs truncate px-4 py-3 font-mono text-[11px] text-text-secondary">
                    {row.metadata ? JSON.stringify(row.metadata) : "-"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
