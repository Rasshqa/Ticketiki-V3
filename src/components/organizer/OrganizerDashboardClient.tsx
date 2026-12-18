"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Plus,
  Calendar,
  MapPin,
  Globe,
  ShieldAlert,
  FileText,
  CreditCard,
  Settings,
} from "lucide-react";
import { formatEventDate, slugify } from "@/lib/format";
import { LocationPicker } from "@/components/maps/LocationPicker";

interface OrgEventSummary {
  id: string;
  title: string;
  slug: string;
  city: string | null;
  venueName: string | null;
  startAt: string;
  seatingMode: string;
  visibility: string;
  status: string;
  tierCount: number;
  totalQuota: number;
  totalSold: number;
}

interface OrganizerDashboardClientProps {
  organizer: {
    id: string;
    name: string;
    slug: string;
    subscriptionTier: string;
    commissionRate: string;
    kycStatus: string;
  };
  initialEvents: OrgEventSummary[];
}

export function OrganizerDashboardClient({
  organizer,
  initialEvents,
}: OrganizerDashboardClientProps) {
  const router = useRouter();
  const [events, setEvents] = useState(initialEvents);
  const [showCreate, setShowCreate] = useState(false);

  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [category, setCategory] = useState("Concerts & Music");
  const [description, setDescription] = useState("");
  const [venueName, setVenueName] = useState("");
  const [venueAddress, setVenueAddress] = useState("");
  const [venueLat, setVenueLat] = useState<number | null>(-6.2088);
  const [venueLng, setVenueLng] = useState<number | null>(106.8456);
  const [city, setCity] = useState("Jakarta");
  const [eventType, setEventType] = useState<"OFFLINE" | "ONLINE" | "HYBRID">("OFFLINE");
  const [seatingMode, setSeatingMode] = useState<"NONE" | "GRID" | "CANVAS" | "HYBRID">("GRID");
  const [visibility, setVisibility] = useState<"PUBLIC" | "UNLISTED" | "PRIVATE">("PUBLIC");
  const [scheduleMode, setScheduleMode] = useState<"SINGLE" | "RANGE">("SINGLE");
  const [singleDate, setSingleDate] = useState(() => {
    const d = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    return d.toISOString().slice(0, 10);
  });
  const [singleStartTime, setSingleStartTime] = useState("18:00");
  const [singleEndTime, setSingleEndTime] = useState("22:00");
  const [startAt, setStartAt] = useState(() => {
    const d = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    return d.toISOString().slice(0, 16);
  });
  const [endAt, setEndAt] = useState(() => {
    const d = new Date(Date.now() + 9 * 24 * 60 * 60 * 1000);
    return d.toISOString().slice(0, 16);
  });
  const [allowRefund, setAllowRefund] = useState(true);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleCreateEvent(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    setError(null);
    const computedStart =
      scheduleMode === "SINGLE"
        ? new Date(`${singleDate}T${singleStartTime}:00`)
        : new Date(startAt);
    const computedEnd =
      scheduleMode === "SINGLE"
        ? new Date(`${singleDate}T${singleEndTime}:00`)
        : new Date(endAt);

    if (computedEnd <= computedStart) {
      setError("Tanggal/jam selesai harus setelah tanggal/jam mulai.");
      setCreating(false);
      return;
    }

    try {
      const res = await fetch("/api/organizer/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          slug: slug || slugify(title),
          category,
          description,
          venueName,
          venueAddress,
          venueLat,
          venueLng,
          city,
          eventType,
          seatingMode,
          visibility,
          startAt: computedStart.toISOString(),
          endAt: computedEnd.toISOString(),
          refundPolicy: {
            allowed: allowRefund,
            deadlineHoursBeforeEvent: 24,
            maxRefundPercent: 100,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Gagal membuat event.");
        return;
      }
      setShowCreate(false);
      router.push(`/organizer/events/${data.event.id}`);
      router.refresh();
    } finally {
      setCreating(false);
    }
  }

  async function refreshList() {
    const res = await fetch("/api/organizer/events", { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      setEvents(data.events);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-maroon-pinstripe flex flex-wrap items-center justify-between gap-4 rounded-3xl p-6 text-surface">
        <div>
          <p className="font-mono text-xs font-semibold uppercase tracking-wider text-accent-gold">
            Organizer Studio · Paket {organizer.subscriptionTier} (Komisi{" "}
            {organizer.commissionRate}%)
          </p>
          <h1 className="mt-1 text-2xl font-bold">{organizer.name}</h1>
          <p className="mt-1 text-xs text-surface/85">
            Tenant slug: <span className="font-mono">{organizer.slug}</span> ·
            Status KYC:{" "}
            <span className="font-mono font-bold">{organizer.kycStatus}</span>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="inline-flex min-h-11 items-center gap-2 rounded-full bg-accent-gold px-5 text-sm font-bold text-text-primary hover:brightness-95"
          >
            <Plus className="h-4 w-4" />
            Buat Event Baru
          </button>
        </div>
      </div>

      {organizer.kycStatus !== "APPROVED" ? (
        <div className="flex items-start gap-3 rounded-2xl border border-accent-gold bg-accent-gold/15 p-4 text-sm text-text-primary">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-brand-maroon" />
          <div>
            <p className="font-bold">Status KYC: {organizer.kycStatus}</p>
            <p className="mt-0.5 text-xs text-text-secondary">
              Anda dapat membuat draft event, Page Builder, dan denah kursi
              secara penuh. Publish event berbayar dan pencairan dana payout
              aktif otomatis setelah Super Admin menyetujui KYC.
            </p>
          </div>
        </div>
      ) : null}

      {/* Quick Tenant Workspace Links */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Link
          href="/organizer/domains"
          className="flex items-center gap-3 rounded-2xl border border-border-subtle bg-surface p-4 transition-colors hover:border-brand-maroon"
        >
          <Globe className="h-5 w-5 text-brand-maroon" />
          <div>
            <p className="text-sm font-bold text-text-primary">
              Subdomain & Custom Domain
            </p>
            <p className="text-xs text-text-secondary">
              Kelola CNAME, DNS & SSL event
            </p>
          </div>
        </Link>
        <Link
          href="/organizer/audit"
          className="flex items-center gap-3 rounded-2xl border border-border-subtle bg-surface p-4 transition-colors hover:border-brand-maroon"
        >
          <FileText className="h-5 w-5 text-brand-maroon" />
          <div>
            <p className="text-sm font-bold text-text-primary">
              Audit Log Panitia
            </p>
            <p className="text-xs text-text-secondary">
              Jejak immutable scan QR, refund, OTS
            </p>
          </div>
        </Link>
        <Link
          href="/organizer/billing"
          className="flex items-center gap-3 rounded-2xl border border-border-subtle bg-surface p-4 transition-colors hover:border-brand-maroon"
        >
          <CreditCard className="h-5 w-5 text-brand-maroon" />
          <div>
            <p className="text-sm font-bold text-text-primary">
              Langganan SaaS & Payout
            </p>
            <p className="text-xs text-text-secondary">
              Upgrade paket & cairkan dana escrow
            </p>
          </div>
        </Link>
      </div>

      {/* Event List */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-text-primary">
            Daftar Event Tenant ({events.length})
          </h2>
          <button
            type="button"
            onClick={() => void refreshList()}
            className="text-xs font-semibold text-brand-maroon hover:underline"
          >
            Muat Ulang
          </button>
        </div>

        {events.length === 0 ? (
          <div className="rounded-3xl border border-border-subtle bg-surface p-10 text-center">
            <p className="font-semibold text-text-primary">
              Belum ada event di tenant Anda
            </p>
            <p className="mt-1 text-sm text-text-secondary">
              Klik Buat Event Baru untuk mulai mengatur tiket, denah kursi, dan
              halaman event.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {events.map((ev) => (
              <div
                key={ev.id}
                className="flex flex-col justify-between rounded-2xl border border-border-subtle bg-surface p-5 shadow-warm-sm"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`rounded-md px-2 py-0.5 font-mono text-[11px] font-bold ${
                        ev.status === "PUBLISHED"
                          ? "bg-status-success/15 text-status-success"
                          : "bg-surface-alt text-text-secondary"
                      }`}
                    >
                      {ev.status} · {ev.visibility}
                    </span>
                    <span className="font-mono text-[11px] text-text-secondary">
                      Seating: {ev.seatingMode}
                    </span>
                  </div>
                  <h3 className="mt-2 text-lg font-bold text-text-primary">
                    {ev.title}
                  </h3>
                  <div className="mt-2 space-y-1 text-xs text-text-secondary">
                    <p className="flex items-center gap-1.5">
                      <Calendar className="h-3.5 w-3.5 text-brand-maroon" />
                      {formatEventDate(ev.startAt)}
                    </p>
                    <p className="flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5 text-brand-maroon" />
                      {ev.venueName}, {ev.city}
                    </p>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border-subtle pt-3">
                  <p className="font-mono text-xs text-text-secondary">
                    Terjual{" "}
                    <strong className="text-text-primary">
                      {ev.totalSold}/{ev.totalQuota}
                    </strong>{" "}
                    ({ev.tierCount} tier)
                  </p>
                  <div className="flex items-center gap-2">
                    {ev.status === "PUBLISHED" ? (
                      <Link
                        href={`/e/${ev.slug}`}
                        className="inline-flex min-h-9 items-center rounded-xl border border-border-subtle bg-surface-alt px-3 text-xs font-semibold text-text-primary hover:border-brand-maroon"
                      >
                        Lihat Publik
                      </Link>
                    ) : null}
                    <Link
                      href={`/organizer/events/${ev.id}`}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-brand-maroon px-3.5 text-xs font-semibold text-surface hover:bg-brand-maroon-dark"
                    >
                      <Settings className="h-3.5 w-3.5" />
                      Kelola Event
                    </Link>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Create Event Modal */}
      {showCreate ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Buat Event Baru"
          className="fixed inset-0 z-50 flex items-center justify-center bg-text-primary/50 p-4"
        >
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-border-subtle bg-surface p-6 shadow-warm-md">
            <h2 className="text-xl font-bold text-text-primary">
              Buat Event Baru
            </h2>
            {error ? (
              <div className="mt-3 rounded-xl bg-status-error/10 p-3 text-xs text-status-error">
                {error}
              </div>
            ) : null}
            <form onSubmit={handleCreateEvent} className="mt-4 space-y-3 text-sm">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="text-xs font-semibold text-text-secondary">
                    Judul Event
                  </span>
                  <input
                    required
                    value={title}
                    onChange={(e) => {
                      setTitle(e.target.value);
                      setSlug(slugify(e.target.value));
                    }}
                    className="mt-1 min-h-11 w-full rounded-xl border border-border-subtle bg-surface-alt px-3"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-semibold text-text-secondary">
                    Slug URL / Subdomain
                  </span>
                  <input
                    required
                    value={slug}
                    onChange={(e) => setSlug(slugify(e.target.value))}
                    className="mt-1 min-h-11 w-full rounded-xl border border-border-subtle bg-surface-alt px-3 font-mono text-xs"
                  />
                </label>
              </div>

              <label className="block">
                <span className="text-xs font-semibold text-text-secondary">
                  Deskripsi
                </span>
                <textarea
                  required
                  minLength={10}
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-border-subtle bg-surface-alt p-3"
                />
              </label>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label className="block">
                  <span className="text-xs font-semibold text-text-secondary">
                    Kategori
                  </span>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="mt-1 min-h-11 w-full rounded-xl border border-border-subtle bg-surface-alt px-3"
                  >
                    <option value="Concerts & Music">Concerts & Music</option>
                    <option value="Seminars & Tech">Seminars & Tech</option>
                    <option value="Workshops & Art">Workshops & Art</option>
                  </select>
                </label>
                <label className="block">
                  <span className="text-xs font-semibold text-text-secondary">
                    Venue
                  </span>
                  <input
                    required
                    value={venueName}
                    onChange={(e) => setVenueName(e.target.value)}
                    className="mt-1 min-h-11 w-full rounded-xl border border-border-subtle bg-surface-alt px-3"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-semibold text-text-secondary">
                    Kota
                  </span>
                  <input
                    required
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="mt-1 min-h-11 w-full rounded-xl border border-border-subtle bg-surface-alt px-3"
                  />
                </label>
              </div>

              {/* Event Schedule Mode: Single Day vs Multi-Day Date Range */}
              <div className="space-y-3 rounded-2xl border border-border-subtle bg-surface-alt p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-text-primary">
                    Jadwal Pelaksanaan Event
                  </span>
                  <div className="inline-flex rounded-xl border border-border-subtle bg-surface p-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setScheduleMode("SINGLE")}
                      className={`min-h-8 rounded-lg px-3 font-semibold ${
                        scheduleMode === "SINGLE"
                          ? "bg-brand-maroon text-surface"
                          : "text-text-secondary"
                      }`}
                    >
                      Satu Hari (Tanggal Tertentu)
                    </button>
                    <button
                      type="button"
                      onClick={() => setScheduleMode("RANGE")}
                      className={`min-h-8 rounded-lg px-3 font-semibold ${
                        scheduleMode === "RANGE"
                          ? "bg-brand-maroon text-surface"
                          : "text-text-secondary"
                      }`}
                    >
                      Multi-Hari (Rentang Tanggal)
                    </button>
                  </div>
                </div>

                {scheduleMode === "SINGLE" ? (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <label className="block">
                      <span className="text-xs font-semibold text-text-secondary">
                        Tanggal Event
                      </span>
                      <input
                        type="date"
                        required
                        value={singleDate}
                        onChange={(e) => setSingleDate(e.target.value)}
                        className="mt-1 min-h-10 w-full rounded-xl border border-border-subtle bg-surface px-3 text-sm"
                      />
                    </label>
                    <label className="block">
                      <span className="text-xs font-semibold text-text-secondary">
                        Jam Mulai
                      </span>
                      <input
                        type="time"
                        required
                        value={singleStartTime}
                        onChange={(e) => setSingleStartTime(e.target.value)}
                        className="mt-1 min-h-10 w-full rounded-xl border border-border-subtle bg-surface px-3 text-sm"
                      />
                    </label>
                    <label className="block">
                      <span className="text-xs font-semibold text-text-secondary">
                        Jam Selesai
                      </span>
                      <input
                        type="time"
                        required
                        value={singleEndTime}
                        onChange={(e) => setSingleEndTime(e.target.value)}
                        className="mt-1 min-h-10 w-full rounded-xl border border-border-subtle bg-surface px-3 text-sm"
                      />
                    </label>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label className="block">
                      <span className="text-xs font-semibold text-text-secondary">
                        Dari Tanggal & Jam
                      </span>
                      <input
                        type="datetime-local"
                        required
                        value={startAt}
                        onChange={(e) => setStartAt(e.target.value)}
                        className="mt-1 min-h-10 w-full rounded-xl border border-border-subtle bg-surface px-3 text-sm"
                      />
                    </label>
                    <label className="block">
                      <span className="text-xs font-semibold text-text-secondary">
                        Sampai Tanggal & Jam
                      </span>
                      <input
                        type="datetime-local"
                        required
                        value={endAt}
                        onChange={(e) => setEndAt(e.target.value)}
                        className="mt-1 min-h-10 w-full rounded-xl border border-border-subtle bg-surface px-3 text-sm"
                      />
                    </label>
                  </div>
                )}
              </div>

              {/* Live Location Picker with OpenStreetMap */}
              <LocationPicker
                value={{
                  venueName,
                  venueAddress,
                  city,
                  lat: venueLat,
                  lng: venueLng,
                }}
                onChange={(next) => {
                  setVenueName(next.venueName);
                  setVenueAddress(next.venueAddress);
                  if (next.city) setCity(next.city);
                  setVenueLat(next.lat);
                  setVenueLng(next.lng);
                }}
              />

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label className="block">
                  <span className="text-xs font-semibold text-text-secondary">
                    Format Event
                  </span>
                  <select
                    value={eventType}
                    onChange={(e) =>
                      setEventType(e.target.value as "OFFLINE" | "ONLINE" | "HYBRID")
                    }
                    className="mt-1 min-h-11 w-full rounded-xl border border-border-subtle bg-surface-alt px-3"
                  >
                    <option value="OFFLINE">OFFLINE</option>
                    <option value="ONLINE">ONLINE</option>
                    <option value="HYBRID">HYBRID</option>
                  </select>
                </label>
                <label className="block">
                  <span className="text-xs font-semibold text-text-secondary">
                    Mode Seating
                  </span>
                  <select
                    value={seatingMode}
                    onChange={(e) =>
                      setSeatingMode(
                        e.target.value as "NONE" | "GRID" | "CANVAS" | "HYBRID"
                      )
                    }
                    className="mt-1 min-h-11 w-full rounded-xl border border-border-subtle bg-surface-alt px-3"
                  >
                    <option value="NONE">NONE (General Admission)</option>
                    <option value="GRID">GRID / Matrix</option>
                    <option value="CANVAS">2D CANVAS (Pro+)</option>
                    <option value="HYBRID">HYBRID (Pro+)</option>
                  </select>
                </label>
                <label className="block">
                  <span className="text-xs font-semibold text-text-secondary">
                    Visibilitas
                  </span>
                  <select
                    value={visibility}
                    onChange={(e) =>
                      setVisibility(
                        e.target.value as "PUBLIC" | "UNLISTED" | "PRIVATE"
                      )
                    }
                    className="mt-1 min-h-11 w-full rounded-xl border border-border-subtle bg-surface-alt px-3"
                  >
                    <option value="PUBLIC">PUBLIC (Marketplace)</option>
                    <option value="UNLISTED">UNLISTED</option>
                    <option value="PRIVATE">PRIVATE</option>
                  </select>
                </label>
              </div>

              <label className="flex items-center gap-2 text-xs text-text-primary">
                <input
                  type="checkbox"
                  checked={allowRefund}
                  onChange={(e) => setAllowRefund(e.target.checked)}
                  className="h-4 w-4 accent-brand-maroon"
                />
                <span>Izinkan pengajuan refund hingga 24 jam sebelum acara</span>
              </label>

              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="min-h-11 rounded-xl border border-border-subtle bg-surface-alt px-4 text-xs font-semibold text-text-primary"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="min-h-11 rounded-xl bg-brand-maroon px-5 text-xs font-bold text-surface hover:bg-brand-maroon-dark disabled:opacity-50"
                >
                  {creating ? "Menyimpan..." : "Simpan & Lanjut Setup"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
