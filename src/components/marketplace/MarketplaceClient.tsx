"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  MapPin,
  Calendar,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Search,
  RefreshCw,
} from "lucide-react";
import { formatEventDate, formatIdr } from "@/lib/format";

export interface MarketplaceEvent {
  id: string;
  title: string;
  slug: string;
  category: string | null;
  description: string | null;
  venueName: string | null;
  city: string | null;
  coverImageUrl: string | null;
  eventType: "OFFLINE" | "ONLINE" | "HYBRID";
  startAt: string;
  endAt: string;
  seatingMode: "NONE" | "GRID" | "CANVAS" | "HYBRID";
  organizerName: string;
  minPrice: number;
  remainingQuota: number;
  isSaved: boolean;
}

interface MarketplaceClientProps {
  initialEvents: MarketplaceEvent[];
  realTicketsBookedCount: number;
  isAuthenticated: boolean;
}

const HERO_TABS = [
  { id: "ALL", label: "All Events" },
  { id: "SEATED", label: "Seated Concerts" },
  { id: "WORKSHOPS", label: "Workshops" },
] as const;

const SEATING_LABELS: Record<MarketplaceEvent["seatingMode"], string> = {
  NONE: "General Admission",
  GRID: "Grid Seating",
  CANVAS: "2D Canvas Floor",
  HYBRID: "Hybrid Arena",
};

export function MarketplaceClient({
  initialEvents,
  realTicketsBookedCount,
  isAuthenticated,
}: MarketplaceClientProps) {
  const searchParams = useSearchParams();
  const [events, setEvents] = useState<MarketplaceEvent[]>(initialEvents);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [heroTab, setHeroTab] = useState<(typeof HERO_TABS)[number]["id"]>("ALL");
  const [q, setQ] = useState("");
  const [city, setCity] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [category, setCategory] = useState(searchParams.get("category") || "ALL");
  const [eventType, setEventType] = useState("ALL");
  const [onlyAvailable, setOnlyAvailable] = useState(false);
  const [page, setPage] = useState(0);
  const pageSize = 6;

  const savedFilter = searchParams.get("saved") === "true";

  const fetchEvents = useCallback(
    async (overrides?: {
      q?: string;
      city?: string;
      dateFrom?: string;
      category?: string;
      heroTab?: (typeof HERO_TABS)[number]["id"];
      eventType?: string;
      onlyAvailable?: boolean;
      saved?: boolean;
    }) => {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        const nextQ = overrides?.q ?? q;
        const nextCity = overrides?.city ?? city;
        const nextDate = overrides?.dateFrom ?? dateFrom;
        const nextCat = overrides?.category ?? category;
        const nextTab = overrides?.heroTab ?? heroTab;
        const nextType = overrides?.eventType ?? eventType;
        const nextAvail = overrides?.onlyAvailable ?? onlyAvailable;
        const nextSaved = overrides?.saved ?? savedFilter;

        if (nextQ.trim()) params.set("q", nextQ.trim());
        if (nextCity.trim()) params.set("city", nextCity.trim());
        if (nextDate) params.set("dateFrom", nextDate);
        if (nextTab === "SEATED") params.set("seatingMode", "SEATED");
        if (nextTab === "WORKSHOPS") params.set("category", "Workshops");
        else if (nextCat && nextCat !== "ALL") params.set("category", nextCat);
        if (nextType && nextType !== "ALL") params.set("eventType", nextType);
        if (nextAvail) params.set("onlyAvailable", "true");
        if (nextSaved) params.set("saved", "true");

        const res = await fetch(`/api/events?${params.toString()}`);
        if (!res.ok) throw new Error("Gagal memuat daftar event.");
        const data = (await res.json()) as { events: MarketplaceEvent[] };
        setEvents(data.events);
        setPage(0);
      } catch (e) {
        setError(
          e instanceof Error ? e.message : "Terjadi kesalahan saat memuat event."
        );
      } finally {
        setLoading(false);
      }
    },
    [q, city, dateFrom, category, heroTab, eventType, onlyAvailable, savedFilter]
  );

  // Sync with sidebar URL params (?category=... or ?saved=true)
  useEffect(() => {
    const urlCategory = searchParams.get("category") || "ALL";
    const urlSaved = searchParams.get("saved") === "true";
    setCategory(urlCategory);
    if (urlCategory !== "ALL" || urlSaved) {
      void fetchEvents({ category: urlCategory, saved: urlSaved });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  async function toggleSaved(eventId: string) {
    if (!isAuthenticated) {
      window.location.href = "/auth";
      return;
    }
    setEvents((prev) =>
      prev.map((e) => (e.id === eventId ? { ...e, isSaved: !e.isSaved } : e))
    );
    try {
      const res = await fetch("/api/saved-events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ eventId }),
      });
      if (!res.ok) throw new Error();
    } catch {
      // Revert optimistic toggle
      setEvents((prev) =>
        prev.map((e) => (e.id === eventId ? { ...e, isSaved: !e.isSaved } : e))
      );
    }
  }

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    void fetchEvents();
  }

  function handleResetFilters() {
    setQ("");
    setCity("");
    setDateFrom("");
    setCategory("ALL");
    setHeroTab("ALL");
    setEventType("ALL");
    setOnlyAvailable(false);
    void fetchEvents({
      q: "",
      city: "",
      dateFrom: "",
      category: "ALL",
      heroTab: "ALL",
      eventType: "ALL",
      onlyAvailable: false,
      saved: false,
    });
  }

  const totalPages = Math.max(1, Math.ceil(events.length / pageSize));
  const pagedEvents = events.slice(page * pageSize, (page + 1) * pageSize);

  return (
    <div className="space-y-8">
      {/* Hero Banner with Maroon Pinstripe & Floating Search Widget */}
      <section className="bg-maroon-pinstripe rounded-3xl p-5 text-surface shadow-warm-md sm:p-8 lg:p-10">
        {realTicketsBookedCount > 0 ? (
          <div className="mb-4 flex items-center gap-3">
            <div className="flex -space-x-2" aria-hidden="true">
              {["KM", "RP", "SD"].map((initials) => (
                <span
                  key={initials}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-full border-2 border-brand-maroon bg-surface font-mono text-[10px] font-bold text-brand-maroon"
                >
                  {initials}
                </span>
              ))}
            </div>
            <p className="text-xs font-medium text-surface/90 sm:text-sm">
              {realTicketsBookedCount.toLocaleString("id-ID")} tiket telah
              diterbitkan melalui Ticketiki
            </p>
          </div>
        ) : null}

        <h1 className="max-w-2xl text-2xl font-bold leading-tight tracking-[-0.02em] text-surface sm:text-4xl lg:text-[42px]">
          Discover & Book Unforgettable Events with Custom Seating
        </h1>
        <p className="mt-2.5 max-w-xl text-sm text-surface/85 sm:text-base">
          Pilih kursi bernomor di denah interaktif, pesan tiket konser dan
          konferensi tanpa bentrok, dan terima E-Ticket QR terenkripsi seketika.
        </p>

        {/* Floating Search Widget */}
        <div className="mt-6">
          <div
            role="tablist"
            aria-label="Filter cepat tipe acara"
            className="inline-flex flex-wrap gap-1.5 rounded-t-2xl bg-brand-maroon-dark/50 p-1.5"
          >
            {HERO_TABS.map((tab) => {
              const active = heroTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setHeroTab(tab.id);
                    void fetchEvents({ heroTab: tab.id });
                  }}
                  className={`min-h-11 rounded-xl px-4 py-2 text-xs font-semibold transition-colors sm:text-sm ${
                    active
                      ? "bg-brand-maroon text-surface"
                      : "bg-surface text-text-primary hover:bg-surface-alt"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <form
            onSubmit={handleSearchSubmit}
            className="rounded-2xl rounded-tl-none border border-border-subtle bg-surface p-4 text-text-primary shadow-warm-md"
          >
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-text-secondary">
                  Event / Artist
                </span>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-secondary" />
                  <input
                    type="text"
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    placeholder="Konser, orkestra, konferensi..."
                    className="min-h-11 w-full rounded-xl border border-border-subtle bg-surface-alt pl-9 pr-3 text-sm text-text-primary placeholder:text-text-secondary"
                  />
                </div>
              </label>

              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-text-secondary">
                  City / Venue
                </span>
                <input
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="Jakarta, Bandung, Surabaya"
                  className="min-h-11 w-full rounded-xl border border-border-subtle bg-surface-alt px-3 text-sm text-text-primary placeholder:text-text-secondary"
                />
              </label>

              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-text-secondary">
                  Date From
                </span>
                <input
                  type="date"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  className="min-h-11 w-full rounded-xl border border-border-subtle bg-surface-alt px-3 text-sm text-text-primary"
                />
              </label>

              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-text-secondary">
                  Category
                </span>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="min-h-11 w-full rounded-xl border border-border-subtle bg-surface-alt px-3 text-sm text-text-primary"
                >
                  <option value="ALL">Semua Kategori</option>
                  <option value="Concerts">Concerts & Music</option>
                  <option value="Seminars">Seminars & Tech</option>
                  <option value="Workshops">Workshops & Art</option>
                </select>
              </label>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border-subtle pt-3">
              <div className="flex flex-wrap items-center gap-2">
                {(["ALL", "OFFLINE", "ONLINE", "HYBRID"] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => {
                      setEventType(t);
                      void fetchEvents({ eventType: t });
                    }}
                    className={`min-h-9 rounded-lg border px-3 text-xs font-semibold transition-colors ${
                      eventType === t
                        ? "border-brand-maroon bg-brand-maroon text-surface"
                        : "border-border-subtle bg-surface-alt text-text-secondary hover:text-text-primary"
                    }`}
                  >
                    {t === "ALL" ? "Semua Format" : t}
                  </button>
                ))}
                <label className="ml-1 inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-text-secondary">
                  <input
                    type="checkbox"
                    checked={onlyAvailable}
                    onChange={(e) => {
                      setOnlyAvailable(e.target.checked);
                      void fetchEvents({ onlyAvailable: e.target.checked });
                    }}
                    className="h-4 w-4 accent-brand-maroon"
                  />
                  <span>Tersedia saja</span>
                </label>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="min-h-11 rounded-full px-3 text-xs font-semibold text-text-secondary hover:bg-surface-alt hover:text-text-primary"
                >
                  Reset
                </button>
                {/* Primary Search CTA in Warm Gold #E8B13C with dark text #231A1C */}
                <button
                  type="submit"
                  className="inline-flex min-h-11 items-center gap-2 rounded-full bg-accent-gold px-6 py-2.5 text-sm font-bold text-text-primary transition-colors hover:brightness-95"
                >
                  <span>Search →</span>
                </button>
              </div>
            </div>
          </form>
        </div>
      </section>

      {/* Event Discovery Grid */}
      <section aria-labelledby="discovery-heading" className="space-y-5">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2
              id="discovery-heading"
              className="text-xl font-semibold text-text-primary sm:text-2xl"
            >
              {savedFilter
                ? "Saved Events"
                : "Trending Events Near You"}
            </h2>
            <p className="mt-0.5 text-sm text-text-secondary">
              {events.length} event publik siap dipesan
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page === 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              aria-label="Halaman sebelumnya"
              className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-border-subtle bg-surface text-text-primary transition-colors hover:bg-surface-alt disabled:opacity-40"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <button
              type="button"
              disabled={page + 1 >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
              aria-label="Halaman berikutnya"
              className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-border-subtle bg-surface text-text-primary transition-colors hover:bg-surface-alt disabled:opacity-40"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Loading State */}
        {loading ? (
          <div
            aria-busy="true"
            aria-label="Memuat daftar event"
            className="grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-3"
          >
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="overflow-hidden rounded-2xl border border-border-subtle bg-surface p-4"
              >
                <div className="aspect-[16/10] w-full animate-pulse rounded-xl bg-surface-alt" />
                <div className="mt-4 h-5 w-3/4 animate-pulse rounded bg-surface-alt" />
                <div className="mt-2 h-4 w-1/2 animate-pulse rounded bg-surface-alt" />
              </div>
            ))}
          </div>
        ) : error ? (
          /* Error State */
          <div
            role="alert"
            className="rounded-2xl border border-status-error/30 bg-surface p-8 text-center"
          >
            <p className="text-base font-semibold text-status-error">
              Gagal memuat direktori event
            </p>
            <p className="mt-1 text-sm text-text-secondary">{error}</p>
            <button
              type="button"
              onClick={() => void fetchEvents()}
              className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand-maroon px-5 py-2.5 text-sm font-semibold text-surface hover:bg-brand-maroon-dark"
            >
              <RefreshCw className="h-4 w-4" />
              <span>Coba Lagi</span>
            </button>
          </div>
        ) : pagedEvents.length === 0 ? (
          /* Empty State */
          <div
            role="status"
            className="rounded-2xl border border-border-subtle bg-surface p-10 text-center"
          >
            <h3 className="text-lg font-semibold text-text-primary">
              Belum ada event yang cocok dengan filter ini
            </h3>
            <p className="mt-1 text-sm text-text-secondary">
              Coba ubah kata kunci pencarian, kota, atau reset filter untuk
              melihat seluruh event yang sedang tayang.
            </p>
            <button
              type="button"
              onClick={handleResetFilters}
              className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-brand-maroon px-5 py-2.5 text-sm font-semibold text-surface hover:bg-brand-maroon-dark"
            >
              Tampilkan Semua Event
            </button>
          </div>
        ) : (
          /* Populated Event Grid */
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-3">
            {pagedEvents.map((ev) => (
              <article
                key={ev.id}
                className="group flex flex-col overflow-hidden rounded-2xl border border-border-subtle bg-surface p-3.5 shadow-warm-sm transition-colors hover:border-brand-maroon/40"
              >
                <div className="relative aspect-[16/10] w-full overflow-hidden rounded-xl bg-surface-alt">
                  <Link href={`/e/${ev.slug}`} className="block h-full w-full">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={ev.coverImageUrl || "/posters/symphony.svg"}
                      alt={ev.title}
                      className="h-full w-full object-cover"
                    />
                  </Link>
                  <button
                    type="button"
                    onClick={() => void toggleSaved(ev.id)}
                    aria-label={
                      ev.isSaved
                        ? `Hapus ${ev.title} dari tersimpan`
                        : `Simpan ${ev.title}`
                    }
                    className={`absolute right-2.5 top-2.5 inline-flex h-10 w-10 items-center justify-center rounded-full border border-border-subtle transition-colors ${
                      ev.isSaved
                        ? "bg-brand-maroon text-surface"
                        : "bg-surface/95 text-text-primary hover:bg-surface-alt"
                    }`}
                  >
                    <Bookmark
                      className="h-4 w-4"
                      fill={ev.isSaved ? "currentColor" : "none"}
                    />
                  </button>
                  <span className="absolute bottom-2.5 left-2.5 rounded-lg bg-surface/95 px-2.5 py-1 font-mono text-[11px] font-semibold text-text-primary">
                    {SEATING_LABELS[ev.seatingMode]}
                  </span>
                </div>

                <div className="mt-3.5 flex flex-1 flex-col justify-between px-1">
                  <div>
                    <p className="text-xs font-medium text-brand-maroon">
                      {ev.category || "Event"} · {ev.eventType}
                    </p>
                    <Link href={`/e/${ev.slug}`}>
                      <h3 className="mt-1 line-clamp-2 text-base font-semibold leading-snug text-text-primary group-hover:text-brand-maroon sm:text-lg">
                        {ev.title}
                      </h3>
                    </Link>
                    <div className="mt-2.5 space-y-1 text-sm text-text-secondary">
                      <p className="flex items-center gap-1.5">
                        <MapPin className="h-4 w-4 shrink-0 text-brand-maroon" />
                        <span className="truncate">
                          {ev.venueName}, {ev.city}
                        </span>
                      </p>
                      <p className="flex items-center gap-1.5">
                        <Calendar className="h-4 w-4 shrink-0 text-brand-maroon" />
                        <span>{formatEventDate(ev.startAt)}</span>
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-border-subtle pt-3">
                    <div>
                      <span className="block text-[11px] text-text-secondary">
                        Mulai dari
                      </span>
                      <span className="font-mono text-sm font-bold text-text-primary">
                        {formatIdr(ev.minPrice)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      {ev.remainingQuota <= 0 ? (
                        <span className="rounded-lg bg-surface-alt px-2.5 py-1 text-xs font-semibold text-status-error">
                          Waitlist
                        </span>
                      ) : ev.remainingQuota <= 15 ? (
                        <span className="rounded-lg bg-accent-gold px-2.5 py-1 text-xs font-bold text-text-primary">
                          Sisa {ev.remainingQuota}
                        </span>
                      ) : null}
                      <Link
                        href={`/e/${ev.slug}`}
                        className="inline-flex min-h-10 items-center rounded-xl bg-brand-maroon px-3.5 py-2 text-xs font-semibold text-surface transition-colors hover:bg-brand-maroon-dark"
                      >
                        Lihat Event
                      </Link>
                    </div>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
