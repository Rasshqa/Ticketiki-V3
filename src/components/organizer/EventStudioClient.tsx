"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Download,
  Plus,
  Trash2,
  UserPlus,
  CheckCircle2,
  XCircle,
  Bell,
  ArrowLeft,
  Calendar,
  Save,
} from "lucide-react";
import type {
  PageBlock,
  PageSeoMeta,
  PageThemeConfig,
  VenueCanvasElement,
} from "@/db/schema";
import {
  formatEventDateTime,
  formatEventScheduleRange,
  formatIdr,
  toDateTimeLocalValue,
} from "@/lib/format";
import { PageBuilderEditor } from "@/components/page-builder/PageBuilderEditor";
import { SeatingStudioEditor } from "@/components/seating/SeatingStudioEditor";
import { LocationPicker } from "@/components/maps/LocationPicker";

interface StudioProps {
  event: {
    id: string;
    title: string;
    slug: string;
    status: string;
    visibility: string;
    seatingMode: "NONE" | "GRID" | "CANVAS" | "HYBRID";
    seatLockMinutes: number;
    startAt: string;
    endAt: string;
    venueName: string;
    venueAddress: string;
    city: string;
    venueLat: number | null;
    venueLng: number | null;
  };
  organizer: {
    subscriptionTier: string;
    kycStatus: string;
    allowAdvancedSeating: boolean;
  };
  initialTiers: Array<{
    id: string;
    name: string;
    colorHex: string;
    price: string;
    quota: number;
    soldCount: number;
    lockedCount: number;
    isSeated: boolean;
    saleStartAt: string | null;
    saleEndAt: string | null;
  }>;
  initialPromos: Array<{
    id: string;
    code: string;
    discountType: string;
    discountValue: string;
    maxUses: number | null;
    maxUsesPerUser: number | null;
    usedCount: number;
    validUntil: string | null;
  }>;
  initialPage: {
    blocksJson: PageBlock[];
    themeConfigJson: PageThemeConfig;
    seoMetaJson: PageSeoMeta;
    isPublished: boolean;
  } | null;
  initialLayout: {
    canvasWidth: number;
    canvasHeight: number;
    elementsJson: VenueCanvasElement[];
  } | null;
  initialSeats: Array<{
    id: string;
    tierId: string;
    zoneName: string | null;
    rowLabel: string | null;
    seatNumber: string | null;
    posX: string;
    posY: string;
    isAccessible: boolean;
    status: "AVAILABLE" | "LOCKED" | "SOLD" | "BLOCKED";
  }>;
}

const TABS = [
  { id: "overview", label: "Tiket & Promo" },
  { id: "builder", label: "Page Builder" },
  { id: "seating", label: "Seating Studio" },
  { id: "staff", label: "Staf & Box Office" },
  { id: "ops", label: "Refund & Waitlist" },
  { id: "analytics", label: "Analitik & CSV" },
] as const;

export function EventStudioClient({
  event,
  organizer,
  initialTiers,
  initialPromos,
  initialPage,
  initialLayout,
  initialSeats,
}: StudioProps) {
  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("overview");
  const [eventStatus, setEventStatus] = useState(event.status);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [statusSuccess, setStatusSuccess] = useState<string | null>(null);

  // Event Schedule & Location State
  const initialSameDay =
    new Date(event.startAt).toDateString() ===
    new Date(event.endAt).toDateString();
  const [scheduleMode, setScheduleMode] = useState<"SINGLE" | "RANGE">(
    initialSameDay ? "SINGLE" : "RANGE"
  );
  const [singleDate, setSingleDate] = useState(() =>
    toDateTimeLocalValue(event.startAt).slice(0, 10)
  );
  const [singleStartTime, setSingleStartTime] = useState(
    () => toDateTimeLocalValue(event.startAt).slice(11, 16) || "18:00"
  );
  const [singleEndTime, setSingleEndTime] = useState(
    () => toDateTimeLocalValue(event.endAt).slice(11, 16) || "22:00"
  );
  const [evStartAt, setEvStartAt] = useState(() =>
    toDateTimeLocalValue(event.startAt)
  );
  const [evEndAt, setEvEndAt] = useState(() => toDateTimeLocalValue(event.endAt));
  const [evVenueName, setEvVenueName] = useState(event.venueName);
  const [evVenueAddress, setEvVenueAddress] = useState(event.venueAddress);
  const [evCity, setEvCity] = useState(event.city);
  const [evLat, setEvLat] = useState<number | null>(event.venueLat);
  const [evLng, setEvLng] = useState<number | null>(event.venueLng);
  const [savingSchedule, setSavingSchedule] = useState(false);

  // Tiers & Promos
  const [tiers, setTiers] = useState(initialTiers);
  const [tierName, setTierName] = useState("");
  const [tierPrice, setTierPrice] = useState("150000");
  const [tierQuota, setTierQuota] = useState("50");
  const [tierColor, setTierColor] = useState("#6E1D2B");
  const [tierSeated, setTierSeated] = useState(event.seatingMode === "GRID");
  const [tierSaleStart, setTierSaleStart] = useState("");
  const [tierSaleEnd, setTierSaleEnd] = useState("");

  const [editingTierId, setEditingTierId] = useState<string | null>(null);
  const [editTierSaleStart, setEditTierSaleStart] = useState("");
  const [editTierSaleEnd, setEditTierSaleEnd] = useState("");

  const [promos, setPromos] = useState(initialPromos);
  const [promoCode, setPromoCode] = useState("");
  const [promoType, setPromoType] = useState<"PERCENTAGE" | "FIXED">("PERCENTAGE");
  const [promoValue, setPromoValue] = useState("15");
  const [promoMaxUses, setPromoMaxUses] = useState("50");

  // Staff & OTS
  const [staffList, setStaffList] = useState<
    Array<{
      id: string;
      name: string;
      email: string;
      roleName: string;
      assignedGate: string | null;
      isActive: boolean;
    }>
  >([]);
  const [maxStaff, setMaxStaff] = useState(25);
  const [staffName, setStaffName] = useState("");
  const [staffEmail, setStaffEmail] = useState("");
  const [staffPassword, setStaffPassword] = useState("");
  const [staffRole, setStaffRole] = useState<"GATE_SCANNER" | "BOX_OFFICE" | "OPS_MANAGER">("GATE_SCANNER");
  const [staffGate, setStaffGate] = useState("Gate Utara");
  const [generatedPass, setGeneratedPass] = useState<string | null>(null);

  // OTS form
  const [otsTierId, setOtsTierId] = useState(initialTiers[0]?.id ?? "");
  const [otsName, setOtsName] = useState("");
  const [otsEmail, setOtsEmail] = useState("");

  // Refunds & Waitlist
  const [refunds, setRefunds] = useState<
    Array<{
      refund: {
        id: string;
        status: string;
        amount: string;
        reason: string | null;
        createdAt: string;
      };
      ticket: { attendeeName: string; attendeeEmail: string };
      tierName: string;
      seatNumber: string | null;
    }>
  >([]);
  const [waitlists, setWaitlists] = useState<
    Array<{
      waitlist: {
        id: string;
        tierId: string;
        email: string;
        phone: string | null;
        status: string;
        createdAt: string;
      };
      tierName: string;
    }>
  >([]);

  // Analytics
  const [analytics, setAnalytics] = useState<{
    summary: {
      grossRevenue: number;
      totalPlatformFees: number;
      paidOrdersCount: number;
      totalActiveTickets: number;
      checkedInCount: number;
      refundedCount: number;
      checkInRate: number;
    };
    checkInsByGate: Array<{ gate: string; count: number }>;
    checkInsByHour: Array<{ hour: string; count: number }>;
    promos: Array<{ id: string; code: string; usedCount: number; maxUses: number | null }>;
  } | null>(null);

  const loadStaff = useCallback(async () => {
    const res = await fetch(`/api/organizer/events/${event.id}/staff`, { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      setStaffList(data.staff);
      setMaxStaff(data.maxStaff);
    }
  }, [event.id]);

  const loadOps = useCallback(async () => {
    const [rRes, wRes] = await Promise.all([
      fetch(`/api/organizer/events/${event.id}/refunds`, { cache: "no-store" }),
      fetch(`/api/organizer/events/${event.id}/waitlists`, { cache: "no-store" }),
    ]);
    if (rRes.ok) setRefunds((await rRes.json()).refunds);
    if (wRes.ok) setWaitlists((await wRes.json()).waitlists);
  }, [event.id]);

  const loadAnalytics = useCallback(async () => {
    const res = await fetch(`/api/organizer/events/${event.id}/analytics`, { cache: "no-store" });
    if (res.ok) setAnalytics(await res.json());
  }, [event.id]);

  useEffect(() => {
    if (tab === "staff") void loadStaff();
    if (tab === "ops") void loadOps();
    if (tab === "analytics") void loadAnalytics();
  }, [tab, loadStaff, loadOps, loadAnalytics]);

  async function togglePublish() {
    setStatusError(null);
    setStatusSuccess(null);
    const nextStatus = eventStatus === "PUBLISHED" ? "DRAFT" : "PUBLISHED";
    const res = await fetch(`/api/organizer/events/${event.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: nextStatus }),
    });
    const data = await res.json();
    if (!res.ok) {
      setStatusError(data.error || "Gagal mengubah status event.");
      return;
    }
    setEventStatus(data.event.status);
    setStatusSuccess(`Status event diubah menjadi ${data.event.status}.`);
  }

  async function handleSaveScheduleAndLocation(e: React.FormEvent) {
    e.preventDefault();
    setStatusError(null);
    setStatusSuccess(null);
    setSavingSchedule(true);

    const start =
      scheduleMode === "SINGLE"
        ? new Date(`${singleDate}T${singleStartTime}:00`)
        : new Date(evStartAt);
    const end =
      scheduleMode === "SINGLE"
        ? new Date(`${singleDate}T${singleEndTime}:00`)
        : new Date(evEndAt);

    if (end <= start) {
      setStatusError("Tanggal/jam selesai event harus setelah tanggal/jam mulai.");
      setSavingSchedule(false);
      return;
    }

    try {
      const res = await fetch(`/api/organizer/events/${event.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          startAt: start.toISOString(),
          endAt: end.toISOString(),
          venueName: evVenueName,
          venueAddress: evVenueAddress,
          city: evCity,
          venueLat: evLat,
          venueLng: evLng,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusError(data.error || "Gagal menyimpan jadwal & lokasi event.");
        return;
      }
      setStatusSuccess("Jadwal pelaksanaan & titik lokasi peta berhasil diperbarui.");
    } finally {
      setSavingSchedule(false);
    }
  }

  async function handleAddTier(e: React.FormEvent) {
    e.preventDefault();
    setStatusError(null);
    setStatusSuccess(null);
    const res = await fetch(`/api/organizer/events/${event.id}/tiers`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: tierName,
        price: Number(tierPrice),
        quota: Number(tierQuota),
        colorHex: tierColor,
        isSeated: tierSeated,
        saleStartAt: tierSaleStart ? new Date(tierSaleStart).toISOString() : null,
        saleEndAt: tierSaleEnd ? new Date(tierSaleEnd).toISOString() : null,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setStatusError(data.error || "Gagal menambah tier.");
      return;
    }
    setTiers((prev) => [...prev, data.tier]);
    setTierName("");
    setTierSaleStart("");
    setTierSaleEnd("");
    setStatusSuccess("Kategori tiket beserta jadwal penjualannya berhasil ditambahkan.");
  }

  async function handleUpdateTierDates(tierId: string) {
    setStatusError(null);
    setStatusSuccess(null);
    const res = await fetch(`/api/organizer/events/${event.id}/tiers`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tierId,
        saleStartAt: editTierSaleStart
          ? new Date(editTierSaleStart).toISOString()
          : null,
        saleEndAt: editTierSaleEnd
          ? new Date(editTierSaleEnd).toISOString()
          : null,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setStatusError(data.error || "Gagal memperbarui jadwal penjualan tiket.");
      return;
    }
    setTiers((prev) =>
      prev.map((t) =>
        t.id === tierId
          ? {
              ...t,
              saleStartAt: data.tier.saleStartAt ?? null,
              saleEndAt: data.tier.saleEndAt ?? null,
            }
          : t
      )
    );
    setEditingTierId(null);
    setStatusSuccess("Jadwal penjualan jenis tiket berhasil diperbarui.");
  }

  async function handleDeleteTier(tierId: string) {
    setStatusError(null);
    const res = await fetch(
      `/api/organizer/events/${event.id}/tiers?tierId=${tierId}`,
      { method: "DELETE" }
    );
    const data = await res.json();
    if (!res.ok) {
      setStatusError(data.error || "Gagal menghapus tier.");
      return;
    }
    setTiers((prev) => prev.filter((t) => t.id !== tierId));
  }

  async function handleAddPromo(e: React.FormEvent) {
    e.preventDefault();
    setStatusError(null);
    const res = await fetch(`/api/organizer/events/${event.id}/promos`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        code: promoCode,
        discountType: promoType,
        discountValue: Number(promoValue),
        maxUses: promoMaxUses ? Number(promoMaxUses) : null,
        maxUsesPerUser: 2,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setStatusError(data.error || "Gagal menambah promo.");
      return;
    }
    setPromos((prev) => [data.promo, ...prev]);
    setPromoCode("");
    setStatusSuccess("Kode promo berhasil dibuat.");
  }

  async function handleAddStaff(e: React.FormEvent) {
    e.preventDefault();
    setStatusError(null);
    setGeneratedPass(null);
    const res = await fetch(`/api/organizer/events/${event.id}/staff`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: staffName,
        email: staffEmail,
        password: staffPassword || undefined,
        roleName: staffRole,
        assignedGate: staffGate,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setStatusError(data.error || "Gagal menambah staf panitia.");
      return;
    }
    if (data.generatedPassword) setGeneratedPass(data.generatedPassword);
    setStaffName("");
    setStaffEmail("");
    setStaffPassword("");
    setStatusSuccess("Akun panitia berhasil ditambahkan & tercatat di audit log.");
    await loadStaff();
  }

  async function toggleStaffActive(staffId: string, isActive: boolean) {
    await fetch(`/api/organizer/events/${event.id}/staff`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ staffId, isActive }),
    });
    await loadStaff();
  }

  async function handleOtsSale(e: React.FormEvent) {
    e.preventDefault();
    setStatusError(null);
    setStatusSuccess(null);
    const res = await fetch(`/api/organizer/events/${event.id}/ots`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tierId: otsTierId,
        quantity: 1,
        attendeeName: otsName,
        attendeeEmail: otsEmail,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setStatusError(data.error || "Gagal memproses penjualan OTS.");
      return;
    }
    setOtsName("");
    setOtsEmail("");
    setStatusSuccess(
      `Penjualan Box Office OTS sukses! ${data.tickets?.length || 1} tiket QR diterbitkan.`
    );
  }

  async function reviewRefund(refundId: string, decision: "APPROVED" | "REJECTED") {
    setStatusError(null);
    setStatusSuccess(null);
    const res = await fetch(`/api/organizer/events/${event.id}/refunds`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refundId, decision }),
    });
    const data = await res.json();
    if (!res.ok) {
      setStatusError(data.error || "Gagal memproses refund.");
      return;
    }
    setStatusSuccess(
      decision === "APPROVED"
        ? `Refund disetujui, QR lama dibatalkan, kursi dilepas, dan ${data.waitlistNotified || 0} antrean waitlist diberitahu.`
        : "Permintaan refund ditolak."
    );
    await loadOps();
  }

  async function notifyWaitlist(tierId: string) {
    const res = await fetch(`/api/organizer/events/${event.id}/waitlists`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tierId, count: 1 }),
    });
    const data = await res.json();
    if (res.ok) {
      setStatusSuccess(`${data.notified} peserta waitlist menerima tautan klaim 30 menit.`);
      await loadOps();
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-border-subtle bg-surface p-5">
        <div>
          <Link
            href="/organizer"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-text-secondary hover:text-brand-maroon"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Kembali ke Organizer Studio
          </Link>
          <h1 className="mt-1 text-2xl font-bold text-text-primary">
            {event.title}
          </h1>
          <p className="font-mono text-xs text-text-secondary">
            /e/{event.slug} · Status: <strong>{eventStatus}</strong> · Mode:{" "}
            {event.seatingMode} ·{" "}
            {formatEventScheduleRange(event.startAt, event.endAt)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/e/${event.slug}`}
            className="inline-flex min-h-10 items-center rounded-xl border border-border-subtle bg-surface-alt px-4 text-xs font-semibold text-text-primary hover:border-brand-maroon"
          >
            Buka Halaman Publik
          </Link>
          <button
            type="button"
            onClick={() => void togglePublish()}
            className={`min-h-10 rounded-xl px-4 text-xs font-bold text-surface transition-colors ${
              eventStatus === "PUBLISHED"
                ? "bg-text-secondary hover:bg-text-primary"
                : "bg-brand-maroon hover:bg-brand-maroon-dark"
            }`}
          >
            {eventStatus === "PUBLISHED" ? "Kembalikan ke Draft" : "Publish Event"}
          </button>
        </div>
      </div>

      {statusError ? (
        <div
          role="alert"
          className="rounded-xl border border-status-error/30 bg-status-error/10 px-4 py-3 text-sm text-status-error"
        >
          {statusError}
        </div>
      ) : null}
      {statusSuccess ? (
        <div
          role="status"
          className="rounded-xl border border-status-success/30 bg-status-success/10 px-4 py-3 text-sm text-status-success"
        >
          {statusSuccess}
        </div>
      ) : null}

      {/* Tabs */}
      <div
        role="tablist"
        aria-label="Navigasi Event Studio"
        className="flex flex-wrap gap-2 border-b border-border-subtle pb-3"
      >
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`min-h-10 rounded-xl px-4 text-xs font-bold transition-colors sm:text-sm ${
              tab === t.id
                ? "bg-brand-maroon text-surface"
                : "border border-border-subtle bg-surface text-text-primary hover:bg-surface-alt"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: Schedule, Location Maps, Tiers & Promos */}
      {tab === "overview" ? (
        <div className="space-y-6">
          {/* Event Schedule (Single-Day / Multi-Day) & Live Location Picker */}
          <form
            onSubmit={handleSaveScheduleAndLocation}
            className="space-y-4 rounded-3xl border border-border-subtle bg-surface p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="flex items-center gap-2 text-base font-bold text-text-primary">
                  <Calendar className="h-4 w-4 text-brand-maroon" />
                  Jadwal Event & Live Location Picker (Maps)
                </h2>
                <p className="text-xs text-text-secondary">
                  Atur apakah event berjalan pada satu tanggal tertentu atau rentang beberapa hari, serta tentukan titik koordinat venue di peta.
                </p>
              </div>
              <button
                type="submit"
                disabled={savingSchedule}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-brand-maroon px-4 text-xs font-bold text-surface hover:bg-brand-maroon-dark disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                {savingSchedule ? "Menyimpan..." : "Simpan Jadwal & Lokasi"}
              </button>
            </div>

            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              <div className="space-y-3 rounded-2xl border border-border-subtle bg-surface-alt p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-text-primary">
                    Durasi Acara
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
                      Satu Hari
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
                      Rentang Multi-Hari
                    </button>
                  </div>
                </div>

                {scheduleMode === "SINGLE" ? (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <label className="block text-xs">
                      <span className="font-semibold text-text-secondary">
                        Pada Tanggal
                      </span>
                      <input
                        type="date"
                        required
                        value={singleDate}
                        onChange={(e) => setSingleDate(e.target.value)}
                        className="mt-1 min-h-10 w-full rounded-xl border border-border-subtle bg-surface px-3 text-sm"
                      />
                    </label>
                    <label className="block text-xs">
                      <span className="font-semibold text-text-secondary">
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
                    <label className="block text-xs">
                      <span className="font-semibold text-text-secondary">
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
                    <label className="block text-xs">
                      <span className="font-semibold text-text-secondary">
                        Mulai (Dari Tanggal)
                      </span>
                      <input
                        type="datetime-local"
                        required
                        value={evStartAt}
                        onChange={(e) => setEvStartAt(e.target.value)}
                        className="mt-1 min-h-10 w-full rounded-xl border border-border-subtle bg-surface px-3 text-sm"
                      />
                    </label>
                    <label className="block text-xs">
                      <span className="font-semibold text-text-secondary">
                        Selesai (Sampai Tanggal)
                      </span>
                      <input
                        type="datetime-local"
                        required
                        value={evEndAt}
                        onChange={(e) => setEvEndAt(e.target.value)}
                        className="mt-1 min-h-10 w-full rounded-xl border border-border-subtle bg-surface px-3 text-sm"
                      />
                    </label>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-3 pt-2 sm:grid-cols-2">
                  <label className="block text-xs">
                    <span className="font-semibold text-text-secondary">
                      Nama Venue
                    </span>
                    <input
                      required
                      value={evVenueName}
                      onChange={(e) => setEvVenueName(e.target.value)}
                      className="mt-1 min-h-10 w-full rounded-xl border border-border-subtle bg-surface px-3 text-sm"
                    />
                  </label>
                  <label className="block text-xs">
                    <span className="font-semibold text-text-secondary">
                      Kota
                    </span>
                    <input
                      required
                      value={evCity}
                      onChange={(e) => setEvCity(e.target.value)}
                      className="mt-1 min-h-10 w-full rounded-xl border border-border-subtle bg-surface px-3 text-sm"
                    />
                  </label>
                </div>
              </div>

              <LocationPicker
                value={{
                  venueName: evVenueName,
                  venueAddress: evVenueAddress,
                  city: evCity,
                  lat: evLat,
                  lng: evLng,
                }}
                onChange={(next) => {
                  setEvVenueName(next.venueName);
                  setEvVenueAddress(next.venueAddress);
                  if (next.city) setEvCity(next.city);
                  setEvLat(next.lat);
                  setEvLng(next.lng);
                }}
              />
            </div>
          </form>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <section className="space-y-4 rounded-3xl border border-border-subtle bg-surface p-5">
            <h2 className="text-base font-bold text-text-primary">
              Kategori Tiket & Jadwal Penjualan per Jenis Tiket
            </h2>
            <ul className="divide-y divide-border-subtle rounded-2xl border border-border-subtle bg-surface-alt">
              {tiers.length === 0 ? (
                <li className="p-4 text-xs text-text-secondary">
                  Belum ada kategori tiket. Tambahkan di bawah.
                </li>
              ) : (
                tiers.map((t) => (
                  <li key={t.id} className="space-y-2 px-4 py-3 text-sm">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <span
                          className="h-3.5 w-3.5 shrink-0 rounded-full"
                          style={{ backgroundColor: t.colorHex }}
                        />
                        <div>
                          <p className="font-semibold text-text-primary">
                            {t.name}
                          </p>
                          <p className="font-mono text-xs text-text-secondary">
                            {formatIdr(t.price)} · Terjual {t.soldCount}/{t.quota}{" "}
                            · {t.isSeated ? "Seated" : "GA"}
                          </p>
                          <p className="mt-0.5 text-[11px] text-brand-maroon">
                            {t.saleStartAt || t.saleEndAt
                              ? `Dijual: ${
                                  t.saleStartAt
                                    ? formatEventDateTime(t.saleStartAt)
                                    : "Sekarang"
                                } s/d ${
                                  t.saleEndAt
                                    ? formatEventDateTime(t.saleEndAt)
                                    : "Hari-H"
                                }`
                              : "Dijual sepanjang event tayang"}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            if (editingTierId === t.id) {
                              setEditingTierId(null);
                            } else {
                              setEditingTierId(t.id);
                              setEditTierSaleStart(
                                toDateTimeLocalValue(t.saleStartAt)
                              );
                              setEditTierSaleEnd(
                                toDateTimeLocalValue(t.saleEndAt)
                              );
                            }
                          }}
                          className="min-h-8 rounded-lg border border-border-subtle bg-surface px-2.5 text-[11px] font-semibold text-text-primary hover:border-brand-maroon"
                        >
                          {editingTierId === t.id ? "Batal" : "Atur Tanggal"}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteTier(t.id)}
                          aria-label={`Hapus tier ${t.name}`}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-status-error hover:bg-status-error/10"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    {editingTierId === t.id ? (
                      <div className="grid grid-cols-1 gap-2 rounded-xl border border-border-subtle bg-surface p-3 text-xs sm:grid-cols-2">
                        <label className="block">
                          <span className="font-semibold text-text-secondary">
                            Mulai Dijual
                          </span>
                          <input
                            type="datetime-local"
                            value={editTierSaleStart}
                            onChange={(e) => setEditTierSaleStart(e.target.value)}
                            className="mt-1 min-h-9 w-full rounded-lg border border-border-subtle bg-surface-alt px-2"
                          />
                        </label>
                        <label className="block">
                          <span className="font-semibold text-text-secondary">
                            Berakhir Dijual
                          </span>
                          <input
                            type="datetime-local"
                            value={editTierSaleEnd}
                            onChange={(e) => setEditTierSaleEnd(e.target.value)}
                            className="mt-1 min-h-9 w-full rounded-lg border border-border-subtle bg-surface-alt px-2"
                          />
                        </label>
                        <div className="sm:col-span-2 flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setEditTierSaleStart("");
                              setEditTierSaleEnd("");
                            }}
                            className="min-h-8 rounded-lg px-2.5 text-[11px] font-semibold text-text-secondary hover:bg-surface-alt"
                          >
                            Reset Bebas Tanggal
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleUpdateTierDates(t.id)}
                            className="min-h-8 rounded-lg bg-brand-maroon px-3 text-[11px] font-bold text-surface"
                          >
                            Simpan Jadwal Tiket
                          </button>
                        </div>
                      </div>
                    ) : null}
                  </li>
                ))
              )}
            </ul>

            <form onSubmit={handleAddTier} className="space-y-3 border-t border-border-subtle pt-4 text-xs">
              <p className="font-bold text-text-primary">Tambah Tier Baru</p>
              <div className="grid grid-cols-2 gap-2">
                <input
                  required
                  placeholder="Nama tier (mis. Early Bird)"
                  value={tierName}
                  onChange={(e) => setTierName(e.target.value)}
                  className="min-h-10 rounded-xl border border-border-subtle bg-surface-alt px-3 text-sm"
                />
                <input
                  type="number"
                  required
                  min={0}
                  placeholder="Harga (IDR)"
                  value={tierPrice}
                  onChange={(e) => setTierPrice(e.target.value)}
                  className="min-h-10 rounded-xl border border-border-subtle bg-surface-alt px-3 font-mono text-sm"
                />
                <input
                  type="number"
                  required
                  min={1}
                  placeholder="Kuota"
                  value={tierQuota}
                  onChange={(e) => setTierQuota(e.target.value)}
                  className="min-h-10 rounded-xl border border-border-subtle bg-surface-alt px-3 font-mono text-sm"
                />
                <input
                  type="color"
                  value={tierColor}
                  onChange={(e) => setTierColor(e.target.value)}
                  className="h-10 w-full rounded-xl border border-border-subtle bg-surface-alt p-1"
                />
                <label className="block">
                  <span className="text-[11px] font-semibold text-text-secondary">
                    Dijual Mulai (Opsional)
                  </span>
                  <input
                    type="datetime-local"
                    value={tierSaleStart}
                    onChange={(e) => setTierSaleStart(e.target.value)}
                    className="mt-1 min-h-10 w-full rounded-xl border border-border-subtle bg-surface-alt px-2.5 text-xs"
                  />
                </label>
                <label className="block">
                  <span className="text-[11px] font-semibold text-text-secondary">
                    Dijual Sampai (Opsional)
                  </span>
                  <input
                    type="datetime-local"
                    value={tierSaleEnd}
                    onChange={(e) => setTierSaleEnd(e.target.value)}
                    className="mt-1 min-h-10 w-full rounded-xl border border-border-subtle bg-surface-alt px-2.5 text-xs"
                  />
                </label>
              </div>
              <label className="flex items-center gap-2 text-text-primary">
                <input
                  type="checkbox"
                  checked={tierSeated}
                  onChange={(e) => setTierSeated(e.target.checked)}
                  className="h-4 w-4 accent-brand-maroon"
                />
                <span>Tier Kursi Bernomor (Seated)</span>
              </label>
              <button
                type="submit"
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-brand-maroon px-4 font-bold text-surface hover:bg-brand-maroon-dark"
              >
                <Plus className="h-4 w-4" /> Tambah Tier
              </button>
            </form>
          </section>

          <section className="space-y-4 rounded-3xl border border-border-subtle bg-surface p-5">
            <h2 className="text-base font-bold text-text-primary">
              Kode Promo & Voucher
            </h2>
            <ul className="divide-y divide-border-subtle rounded-2xl border border-border-subtle bg-surface-alt">
              {promos.length === 0 ? (
                <li className="p-4 text-xs text-text-secondary">
                  Belum ada kode promo aktif.
                </li>
              ) : (
                promos.map((p) => (
                  <li
                    key={p.id}
                    className="flex items-center justify-between px-4 py-3 text-sm"
                  >
                    <div>
                      <p className="font-mono font-bold text-brand-maroon">
                        {p.code}
                      </p>
                      <p className="text-xs text-text-secondary">
                        {p.discountType === "PERCENTAGE"
                          ? `Diskon ${p.discountValue}%`
                          : `Potongan ${formatIdr(p.discountValue)}`}{" "}
                        · Terpakai {p.usedCount}/{p.maxUses ?? "∞"}
                      </p>
                    </div>
                  </li>
                ))
              )}
            </ul>

            <form onSubmit={handleAddPromo} className="space-y-3 border-t border-border-subtle pt-4 text-xs">
              <p className="font-bold text-text-primary">Buat Kode Promo</p>
              <div className="grid grid-cols-2 gap-2">
                <input
                  required
                  placeholder="KODE (mis. EARLY20)"
                  value={promoCode}
                  onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                  className="min-h-10 rounded-xl border border-border-subtle bg-surface-alt px-3 font-mono text-sm uppercase"
                />
                <select
                  value={promoType}
                  onChange={(e) =>
                    setPromoType(e.target.value as "PERCENTAGE" | "FIXED")
                  }
                  className="min-h-10 rounded-xl border border-border-subtle bg-surface-alt px-3 text-sm"
                >
                  <option value="PERCENTAGE">Persentase (%)</option>
                  <option value="FIXED">Nominal (Rp)</option>
                </select>
                <input
                  type="number"
                  required
                  min={1}
                  placeholder="Nilai diskon"
                  value={promoValue}
                  onChange={(e) => setPromoValue(e.target.value)}
                  className="min-h-10 rounded-xl border border-border-subtle bg-surface-alt px-3 font-mono text-sm"
                />
                <input
                  type="number"
                  min={1}
                  placeholder="Maks penggunaan"
                  value={promoMaxUses}
                  onChange={(e) => setPromoMaxUses(e.target.value)}
                  className="min-h-10 rounded-xl border border-border-subtle bg-surface-alt px-3 font-mono text-sm"
                />
              </div>
              <button
                type="submit"
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-brand-maroon px-4 font-bold text-surface hover:bg-brand-maroon-dark"
              >
                <Plus className="h-4 w-4" /> Buat Promo
              </button>
            </form>
          </section>
          </div>
        </div>
      ) : null}

      {/* TAB 2: Page Builder */}
      {tab === "builder" ? (
        <PageBuilderEditor
          eventId={event.id}
          eventSlug={event.slug}
          initialBlocks={initialPage?.blocksJson ?? []}
          initialTheme={initialPage?.themeConfigJson ?? {}}
          initialSeo={initialPage?.seoMetaJson ?? {}}
          initialPublished={initialPage?.isPublished ?? false}
        />
      ) : null}

      {/* TAB 3: Seating Studio */}
      {tab === "seating" ? (
        <SeatingStudioEditor
          eventId={event.id}
          initialMode={event.seatingMode}
          allowAdvancedSeating={organizer.allowAdvancedSeating}
          tiers={tiers}
          initialElements={initialLayout?.elementsJson ?? []}
          initialSeats={initialSeats.map((s) => ({
            ...s,
            posX: Number(s.posX),
            posY: Number(s.posY),
          }))}
          canvasWidth={initialLayout?.canvasWidth ?? 1000}
          canvasHeight={initialLayout?.canvasHeight ?? 560}
        />
      ) : null}

      {/* TAB 4: Staff & Box Office OTS */}
      {tab === "staff" ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <section className="space-y-4 rounded-3xl border border-border-subtle bg-surface p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-text-primary">
                Akun Staf / Panitia ({staffList.filter((s) => s.isActive).length}/
                {maxStaff})
              </h2>
              <Link
                href="/scanner"
                className="text-xs font-semibold text-brand-maroon hover:underline"
              >
                Buka Web Scanner
              </Link>
            </div>

            {generatedPass ? (
              <div className="rounded-xl border border-accent-gold bg-accent-gold/15 p-3 text-xs">
                Password sementara panitia baru:{" "}
                <strong className="font-mono">{generatedPass}</strong> (catat
                sekarang).
              </div>
            ) : null}

            <ul className="divide-y divide-border-subtle rounded-2xl border border-border-subtle bg-surface-alt">
              {staffList.map((s) => (
                <li
                  key={s.id}
                  className="flex items-center justify-between gap-3 px-4 py-3 text-xs"
                >
                  <div>
                    <p className="font-bold text-text-primary">
                      {s.name}{" "}
                      <span className="font-mono text-brand-maroon">
                        ({s.roleName})
                      </span>
                    </p>
                    <p className="text-text-secondary">
                      {s.email} · {s.assignedGate || "Gate Umum"}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void toggleStaffActive(s.id, !s.isActive)}
                    className={`min-h-9 rounded-lg px-3 font-semibold ${
                      s.isActive
                        ? "border border-status-error/40 text-status-error hover:bg-status-error/10"
                        : "bg-status-success text-surface"
                    }`}
                  >
                    {s.isActive ? "Cabut Akses" : "Aktifkan"}
                  </button>
                </li>
              ))}
            </ul>

            <form onSubmit={handleAddStaff} className="space-y-2.5 border-t border-border-subtle pt-4 text-xs">
              <p className="font-bold text-text-primary">Tambah Staf Panitia</p>
              <div className="grid grid-cols-2 gap-2">
                <input
                  required
                  placeholder="Nama panitia"
                  value={staffName}
                  onChange={(e) => setStaffName(e.target.value)}
                  className="min-h-10 rounded-xl border border-border-subtle bg-surface-alt px-3 text-sm"
                />
                <input
                  required
                  type="email"
                  placeholder="email@panitia.com"
                  value={staffEmail}
                  onChange={(e) => setStaffEmail(e.target.value)}
                  className="min-h-10 rounded-xl border border-border-subtle bg-surface-alt px-3 text-sm"
                />
                <select
                  value={staffRole}
                  onChange={(e) =>
                    setStaffRole(
                      e.target.value as
                        | "GATE_SCANNER"
                        | "BOX_OFFICE"
                        | "OPS_MANAGER"
                    )
                  }
                  className="min-h-10 rounded-xl border border-border-subtle bg-surface-alt px-3 text-sm"
                >
                  <option value="GATE_SCANNER">GATE_SCANNER (Scan QR)</option>
                  <option value="BOX_OFFICE">BOX_OFFICE (Scan + OTS)</option>
                  <option value="OPS_MANAGER">OPS_MANAGER (Full Ops)</option>
                </select>
                <input
                  required
                  placeholder="Pos / Gate"
                  value={staffGate}
                  onChange={(e) => setStaffGate(e.target.value)}
                  className="min-h-10 rounded-xl border border-border-subtle bg-surface-alt px-3 text-sm"
                />
              </div>
              <input
                type="password"
                placeholder="Password opsional (kosongkan untuk auto-generate)"
                value={staffPassword}
                onChange={(e) => setStaffPassword(e.target.value)}
                className="min-h-10 w-full rounded-xl border border-border-subtle bg-surface-alt px-3 text-sm"
              />
              <button
                type="submit"
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-brand-maroon px-4 font-bold text-surface hover:bg-brand-maroon-dark"
              >
                <UserPlus className="h-4 w-4" /> Tambah Panitia
              </button>
            </form>
          </section>

          <section className="space-y-4 rounded-3xl border border-border-subtle bg-surface p-5">
            <h2 className="text-base font-bold text-text-primary">
              Box Office: Penjualan On-The-Spot (OTS)
            </h2>
            <p className="text-xs text-text-secondary">
              Terbitkan tiket QR instan untuk pembelian langsung di loket venue
              (tercatat di audit log).
            </p>
            <form onSubmit={handleOtsSale} className="space-y-3 text-xs">
              <select
                value={otsTierId}
                onChange={(e) => setOtsTierId(e.target.value)}
                className="min-h-11 w-full rounded-xl border border-border-subtle bg-surface-alt px-3 text-sm"
              >
                {tiers
                  .filter((t) => !t.isSeated)
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({formatIdr(t.price)})
                    </option>
                  ))}
              </select>
              <input
                required
                placeholder="Nama peserta OTS"
                value={otsName}
                onChange={(e) => setOtsName(e.target.value)}
                className="min-h-11 w-full rounded-xl border border-border-subtle bg-surface-alt px-3 text-sm"
              />
              <input
                required
                type="email"
                placeholder="Email peserta OTS"
                value={otsEmail}
                onChange={(e) => setOtsEmail(e.target.value)}
                className="min-h-11 w-full rounded-xl border border-border-subtle bg-surface-alt px-3 text-sm"
              />
              <button
                type="submit"
                disabled={tiers.filter((t) => !t.isSeated).length === 0}
                className="min-h-11 w-full rounded-xl bg-brand-maroon font-bold text-surface hover:bg-brand-maroon-dark disabled:opacity-50"
              >
                Terbitkan Tiket OTS Sekarang
              </button>
            </form>
          </section>
        </div>
      ) : null}

      {/* TAB 5: Refunds & Waitlist */}
      {tab === "ops" ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <section className="space-y-3 rounded-3xl border border-border-subtle bg-surface p-5">
            <h2 className="text-base font-bold text-text-primary">
              Antrean Pengajuan Refund ({refunds.length})
            </h2>
            {refunds.length === 0 ? (
              <p className="text-xs text-text-secondary">
                Belum ada pengajuan refund pada event ini.
              </p>
            ) : (
              <ul className="space-y-3">
                {refunds.map((item) => (
                  <li
                    key={item.refund.id}
                    className="rounded-2xl border border-border-subtle bg-surface-alt p-4 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-bold text-text-primary">
                        {item.ticket.attendeeName} ({item.tierName}
                        {item.seatNumber ? ` · ${item.seatNumber}` : ""})
                      </p>
                      <span className="rounded-md bg-surface px-2 py-0.5 font-mono font-bold text-brand-maroon">
                        {item.refund.status}
                      </span>
                    </div>
                    <p className="mt-1 text-text-secondary">
                      Nominal pro-rata: <strong>{formatIdr(item.refund.amount)}</strong> · Alasan:{" "}
                      {item.refund.reason}
                    </p>
                    {item.refund.status === "PENDING" ? (
                      <div className="mt-3 flex gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            void reviewRefund(item.refund.id, "APPROVED")
                          }
                          className="inline-flex min-h-9 items-center gap-1 rounded-xl bg-status-success px-3 font-bold text-surface"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" /> Setujui &
                          Lepas Kursi
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void reviewRefund(item.refund.id, "REJECTED")
                          }
                          className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-status-error/40 px-3 font-bold text-status-error"
                        >
                          <XCircle className="h-3.5 w-3.5" /> Tolak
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
              Daftar Tunggu / Waitlist ({waitlists.length})
            </h2>
            {waitlists.length === 0 ? (
              <p className="text-xs text-text-secondary">
                Belum ada peserta di daftar tunggu.
              </p>
            ) : (
              <ul className="space-y-2.5">
                {waitlists.map((w) => (
                  <li
                    key={w.waitlist.id}
                    className="flex items-center justify-between gap-2 rounded-2xl border border-border-subtle bg-surface-alt p-3.5 text-xs"
                  >
                    <div>
                      <p className="font-bold text-text-primary">
                        {w.waitlist.email}
                      </p>
                      <p className="text-text-secondary">
                        {w.tierName} · Status:{" "}
                        <span className="font-mono font-bold">
                          {w.waitlist.status}
                        </span>
                      </p>
                    </div>
                    {w.waitlist.status === "WAITING" ? (
                      <button
                        type="button"
                        onClick={() => void notifyWaitlist(w.waitlist.tierId)}
                        className="inline-flex min-h-9 items-center gap-1 rounded-xl bg-brand-maroon px-3 font-semibold text-surface"
                      >
                        <Bell className="h-3.5 w-3.5" /> Kirim Tautan Klaim
                      </button>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      ) : null}

      {/* TAB 6: Analytics & CSV Export */}
      {tab === "analytics" ? (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-bold text-text-primary">
              Analitik Penjualan & Check-in Gate
            </h2>
            <a
              href={`/api/organizer/events/${event.id}/export`}
              className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-brand-maroon px-4 text-xs font-bold text-surface hover:bg-brand-maroon-dark"
            >
              <Download className="h-4 w-4" />
              Export Peserta & Transaksi (CSV)
            </a>
          </div>

          {!analytics ? (
            <p className="text-sm text-text-secondary">Memuat analitik...</p>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                <div className="rounded-2xl border border-border-subtle bg-surface p-4">
                  <p className="text-xs text-text-secondary">Pendapatan Bersih</p>
                  <p className="mt-1 font-mono text-xl font-bold text-brand-maroon">
                    {formatIdr(analytics.summary.grossRevenue)}
                  </p>
                </div>
                <div className="rounded-2xl border border-border-subtle bg-surface p-4">
                  <p className="text-xs text-text-secondary">Tiket Aktif</p>
                  <p className="mt-1 font-mono text-xl font-bold text-text-primary">
                    {analytics.summary.totalActiveTickets}
                  </p>
                </div>
                <div className="rounded-2xl border border-border-subtle bg-surface p-4">
                  <p className="text-xs text-text-secondary">Check-in Rate</p>
                  <p className="mt-1 font-mono text-xl font-bold text-status-success">
                    {analytics.summary.checkInRate}% ({analytics.summary.checkedInCount})
                  </p>
                </div>
                <div className="rounded-2xl border border-border-subtle bg-surface p-4">
                  <p className="text-xs text-text-secondary">Tiket Di-refund</p>
                  <p className="mt-1 font-mono text-xl font-bold text-status-error">
                    {analytics.summary.refundedCount}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                <div className="rounded-2xl border border-border-subtle bg-surface p-5">
                  <h3 className="text-sm font-bold text-text-primary">
                    Check-in Sukses per Pos / Gate
                  </h3>
                  {analytics.checkInsByGate.length === 0 ? (
                    <p className="mt-3 text-xs text-text-secondary">
                      Belum ada data check-in.
                    </p>
                  ) : (
                    <ul className="mt-3 space-y-2 text-xs">
                      {analytics.checkInsByGate.map((g) => (
                        <li
                          key={g.gate}
                          className="flex items-center justify-between rounded-xl bg-surface-alt px-3.5 py-2.5"
                        >
                          <span className="font-semibold text-text-primary">
                            {g.gate}
                          </span>
                          <span className="font-mono font-bold text-brand-maroon">
                            {g.count} scan
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="rounded-2xl border border-border-subtle bg-surface p-5">
                  <h3 className="text-sm font-bold text-text-primary">
                    Performa Kode Promo
                  </h3>
                  {analytics.promos.length === 0 ? (
                    <p className="mt-3 text-xs text-text-secondary">
                      Belum ada kode promo.
                    </p>
                  ) : (
                    <ul className="mt-3 space-y-2 text-xs">
                      {analytics.promos.map((p) => (
                        <li
                          key={p.id}
                          className="flex items-center justify-between rounded-xl bg-surface-alt px-3.5 py-2.5"
                        >
                          <span className="font-mono font-bold text-brand-maroon">
                            {p.code}
                          </span>
                          <span className="font-mono text-text-primary">
                            {p.usedCount} / {p.maxUses ?? "∞"} dipakai
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
