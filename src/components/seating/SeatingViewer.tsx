"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ZoomIn, ZoomOut, RotateCcw, Clock, Users, AlertCircle, CheckCircle2 } from "lucide-react";
import type { VenueCanvasElement } from "@/db/schema";
import { formatEventDateTime, formatIdr } from "@/lib/format";

export interface PublicTier {
  id: string;
  name: string;
  colorHex: string;
  price: string;
  quota: number;
  soldCount: number;
  lockedCount: number;
  isSeated: boolean;
  saleStartAt?: string | null;
  saleEndAt?: string | null;
}

function getTierSaleWindowState(tier: PublicTier): {
  active: boolean;
  statusLabel: string | null;
  windowLabel: string | null;
} {
  const now = Date.now();
  const start = tier.saleStartAt ? new Date(tier.saleStartAt).getTime() : null;
  const end = tier.saleEndAt ? new Date(tier.saleEndAt).getTime() : null;

  let windowLabel: string | null = null;
  if (tier.saleStartAt && tier.saleEndAt) {
    windowLabel = `Periode jual: ${formatEventDateTime(tier.saleStartAt)} s/d ${formatEventDateTime(tier.saleEndAt)}`;
  } else if (tier.saleStartAt) {
    windowLabel = `Mulai dijual: ${formatEventDateTime(tier.saleStartAt)}`;
  } else if (tier.saleEndAt) {
    windowLabel = `Dijual hingga: ${formatEventDateTime(tier.saleEndAt)}`;
  }

  if (start !== null && now < start) {
    return {
      active: false,
      statusLabel: `Dibuka ${formatEventDateTime(tier.saleStartAt!)}`,
      windowLabel,
    };
  }
  if (end !== null && now > end) {
    return {
      active: false,
      statusLabel: "Penjualan Berakhir",
      windowLabel,
    };
  }
  return { active: true, statusLabel: null, windowLabel };
}

export interface PublicSeat {
  id: string;
  tierId: string;
  zoneName: string | null;
  rowLabel: string | null;
  seatNumber: string | null;
  posX: string;
  posY: string;
  isAccessible: boolean;
  status: "AVAILABLE" | "LOCKED" | "SOLD" | "BLOCKED";
}

interface SeatingViewerProps {
  eventId: string;
  eventSlug: string;
  seatingMode: "NONE" | "GRID" | "CANVAS" | "HYBRID";
  seatLockMinutes: number;
  commissionRate: number;
  canvasWidth: number;
  canvasHeight: number;
  elements: VenueCanvasElement[];
  initialTiers: PublicTier[];
  initialSeats: PublicSeat[];
  user: { id: string; name: string; email: string; phone: string | null } | null;
  claimToken?: string;
}

export function SeatingViewer({
  eventId,
  eventSlug,
  seatingMode,
  seatLockMinutes,
  commissionRate,
  canvasWidth,
  canvasHeight,
  elements,
  initialTiers,
  initialSeats,
  user,
  claimToken,
}: SeatingViewerProps) {
  const router = useRouter();
  const [tiers, setTiers] = useState<PublicTier[]>(initialTiers);
  const [seats, setSeats] = useState<PublicSeat[]>(initialSeats);
  const [selectedSeatIds, setSelectedSeatIds] = useState<string[]>([]);
  const [gaQuantities, setGaQuantities] = useState<Record<string, number>>({});
  const [zoom, setZoom] = useState(1);

  const [buyerName, setBuyerName] = useState(user?.name || "");
  const [buyerEmail, setBuyerEmail] = useState(user?.email || "");
  const [buyerPhone, setBuyerPhone] = useState(user?.phone || "");
  const [promoCode, setPromoCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Waitlist modal state
  const [waitlistTier, setWaitlistTier] = useState<PublicTier | null>(null);
  const [wlEmail, setWlEmail] = useState(user?.email || "");
  const [wlPhone, setWlPhone] = useState(user?.phone || "");
  const [wlMessage, setWlMessage] = useState<string | null>(null);
  const [wlBusy, setWlBusy] = useState(false);

  const tierMap = useMemo(
    () => new Map(tiers.map((t) => [t.id, t])),
    [tiers]
  );

  // 5-second adaptive polling for live seat lock/sold updates
  useEffect(() => {
    const interval = setInterval(async () => {
      try {
        const res = await fetch(`/api/events/${eventSlug}/seats`, {
          cache: "no-store",
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          tiers: Array<{
            id: string;
            quota: number;
            soldCount: number;
            lockedCount: number;
          }>;
          seats: Array<{ id: string; status: PublicSeat["status"] }>;
        };
        const tierUpdates = new Map(data.tiers.map((t) => [t.id, t]));
        setTiers((prev) =>
          prev.map((t) => {
            const u = tierUpdates.get(t.id);
            return u
              ? {
                  ...t,
                  quota: u.quota,
                  soldCount: u.soldCount,
                  lockedCount: u.lockedCount,
                }
              : t;
          })
        );
        const seatStatusMap = new Map(data.seats.map((s) => [s.id, s.status]));
        setSeats((prev) =>
          prev.map((s) => {
            const st = seatStatusMap.get(s.id);
            return st ? { ...s, status: st } : s;
          })
        );
        // Deselect any seat that became LOCKED or SOLD by another user
        setSelectedSeatIds((prev) =>
          prev.filter((id) => seatStatusMap.get(id) === "AVAILABLE")
        );
      } catch {
        // Ignore transient polling failures
      }
    }, 5000);
    return () => clearInterval(interval);
  }, [eventSlug]);

  function toggleSeat(seat: PublicSeat) {
    if (seat.status !== "AVAILABLE") return;
    const tier = tierMap.get(seat.tierId);
    if (tier && !getTierSaleWindowState(tier).active) {
      setError(`Penjualan kategori ${tier.name} belum dibuka atau sudah berakhir.`);
      return;
    }
    setError(null);
    setSelectedSeatIds((prev) =>
      prev.includes(seat.id)
        ? prev.filter((id) => id !== seat.id)
        : prev.length >= 10
          ? prev
          : [...prev, seat.id]
    );
  }

  function updateGaQty(tierId: string, delta: number, maxAvail: number) {
    setError(null);
    setGaQuantities((prev) => {
      const next = Math.max(0, Math.min(Math.min(10, maxAvail), (prev[tierId] ?? 0) + delta));
      return { ...prev, [tierId]: next };
    });
  }

  const selectedSeatsList = useMemo(
    () => seats.filter((s) => selectedSeatIds.includes(s.id)),
    [seats, selectedSeatIds]
  );

  const summary = useMemo(() => {
    let count = 0;
    let subtotal = 0;
    for (const s of selectedSeatsList) {
      const tier = tierMap.get(s.tierId);
      if (tier) {
        count += 1;
        subtotal += Number(tier.price);
      }
    }
    for (const [tierId, qty] of Object.entries(gaQuantities)) {
      if (qty > 0) {
        const tier = tierMap.get(tierId);
        if (tier) {
          count += qty;
          subtotal += Number(tier.price) * qty;
        }
      }
    }
    const estFee =
      subtotal > 0 ? Math.round((subtotal * commissionRate) / 100) : 0;
    return { count, subtotal, estFee, total: subtotal + estFee };
  }, [selectedSeatsList, gaQuantities, tierMap, commissionRate]);

  async function handleCheckout(e: React.FormEvent) {
    e.preventDefault();
    if (!user) {
      router.push(`/auth?next=${encodeURIComponent(`/e/${eventSlug}`)}`);
      return;
    }
    if (summary.count === 0) {
      setError("Pilih minimal 1 kursi atau tiket terlebih dahulu.");
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const itemsMap = new Map<
        string,
        { tierId: string; quantity: number; seatIds?: string[] }
      >();

      for (const seat of selectedSeatsList) {
        const prev = itemsMap.get(seat.tierId) ?? {
          tierId: seat.tierId,
          quantity: 0,
          seatIds: [],
        };
        prev.quantity += 1;
        prev.seatIds = [...(prev.seatIds ?? []), seat.id];
        itemsMap.set(seat.tierId, prev);
      }

      for (const [tierId, qty] of Object.entries(gaQuantities)) {
        if (qty > 0) {
          itemsMap.set(tierId, { tierId, quantity: qty });
        }
      }

      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventId,
          buyerName,
          buyerEmail,
          buyerPhone,
          promoCode: promoCode.trim() || undefined,
          waitlistClaimToken: claimToken || undefined,
          items: [...itemsMap.values()],
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Gagal memproses pemesanan.");
        return;
      }

      if (data.isFreeOrder) {
        router.push("/my-tickets");
      } else {
        router.push(data.checkoutUrl || `/checkout/${data.order.id}`);
      }
    } catch {
      setError("Gagal menghubungi server checkout. Silakan coba lagi.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleJoinWaitlist(e: React.FormEvent) {
    e.preventDefault();
    if (!waitlistTier) return;
    setWlBusy(true);
    setWlMessage(null);
    try {
      const res = await fetch("/api/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventId,
          tierId: waitlistTier.id,
          email: wlEmail,
          phone: wlPhone,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setWlMessage(data.error || "Gagal mendaftar waitlist.");
        return;
      }
      setWlMessage(data.message);
    } finally {
      setWlBusy(false);
    }
  }

  const showInteractiveMap =
    seatingMode !== "NONE" && (seats.length > 0 || elements.length > 0);
  const nonSeatedTiers = tiers.filter((t) => !t.isSeated);

  return (
    <div id="ticket-selection" className="space-y-6">
      {claimToken ? (
        <div className="flex items-center gap-3 rounded-2xl border border-status-success/40 bg-status-success/10 px-4 py-3 text-sm text-status-success">
          <CheckCircle2 className="h-5 w-5 shrink-0" />
          <span>
            Tautan klaim Waitlist aktif (<span className="font-mono">{claimToken.slice(0, 12)}</span>). Selesaikan pemilihan tiket sebelum masa klaim 30 menit berakhir.
          </span>
        </div>
      ) : null}

      {/* Interactive Venue Map (Grid / 2D Canvas / Hybrid) */}
      {showInteractiveMap ? (
        <div className="overflow-hidden rounded-3xl border border-border-subtle bg-surface shadow-warm-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-subtle px-5 py-4">
            <div>
              <h3 className="text-base font-semibold text-text-primary">
                Peta Venue Interaktif ({seatingMode})
              </h3>
              <p className="text-xs text-text-secondary">
                Klik kursi bernomor atau zona standing untuk memilih. Status kursi diperbarui otomatis tiap 5 detik.
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.15).toFixed(2)))}
                aria-label="Perkecil peta"
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-border-subtle bg-surface-alt text-text-primary hover:border-brand-maroon"
              >
                <ZoomOut className="h-4 w-4" />
              </button>
              <span className="min-w-[50px] text-center font-mono text-xs font-semibold text-text-secondary">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(2, +(z + 0.15).toFixed(2)))}
                aria-label="Perbesar peta"
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-border-subtle bg-surface-alt text-text-primary hover:border-brand-maroon"
              >
                <ZoomIn className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setZoom(1)}
                aria-label="Reset zoom"
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-border-subtle bg-surface-alt text-text-primary hover:border-brand-maroon"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Seat Legend (Exact UI Brief Palette) */}
          <div className="flex flex-wrap items-center gap-4 border-b border-border-subtle bg-surface-alt/60 px-5 py-2.5 text-xs text-text-secondary">
            {tiers.map((t) => (
              <span key={t.id} className="inline-flex items-center gap-1.5 font-medium text-text-primary">
                <span
                  className="inline-block h-3.5 w-3.5 rounded-sm"
                  style={{ backgroundColor: t.colorHex }}
                />
                {t.name} ({formatIdr(t.price)})
              </span>
            ))}
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-3.5 w-3.5 rounded-sm border-2 border-accent-gold bg-brand-maroon" />
              Selected
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-3.5 w-3.5 rounded-sm bg-seat-locked" />
              Locked
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-3.5 w-3.5 rounded-sm bg-border-subtle text-center text-[9px] leading-[14px] text-text-secondary">
                ✕
              </span>
              Sold
            </span>
          </div>

          {/* SVG Venue Canvas on #F4F1EC Warm Broken White */}
          <div className="overflow-auto bg-canvas p-4">
            <div
              style={{
                width: `${canvasWidth * zoom}px`,
                minWidth: "100%",
              }}
              className="mx-auto"
            >
              <svg
                viewBox={`0 0 ${canvasWidth} ${canvasHeight}`}
                className="h-auto w-full select-none"
                role="img"
                aria-label="Denah kursi dan zona interaktif"
              >
                <rect
                  x={0}
                  y={0}
                  width={canvasWidth}
                  height={canvasHeight}
                  rx={16}
                  fill="#F4F1EC"
                />

                {/* Venue Elements: Stage, Standing Polygons, Aisles, FOH, Facilities */}
                {elements.map((el) => {
                  if (el.type === "zone_polygon" && el.points && el.points.length >= 3) {
                    const pts = el.points.map((p) => `${p.x},${p.y}`).join(" ");
                    const linkedTier = el.tierId ? tierMap.get(el.tierId) : undefined;
                    const rem = linkedTier
                      ? Math.max(0, linkedTier.quota - linkedTier.soldCount - linkedTier.lockedCount)
                      : 0;
                    const qty = linkedTier ? (gaQuantities[linkedTier.id] ?? 0) : 0;
                    const cx =
                      el.points.reduce((s, p) => s + p.x, 0) / el.points.length;
                    const cy =
                      el.points.reduce((s, p) => s + p.y, 0) / el.points.length;

                    return (
                      <g
                        key={el.id}
                        role="button"
                        tabIndex={0}
                        aria-label={`Zona ${el.label}, sisa ${rem} tiket`}
                        onClick={() => {
                          if (linkedTier && rem > 0) {
                            updateGaQty(linkedTier.id, 1, rem);
                          }
                        }}
                        onKeyDown={(e) => {
                          if (
                            (e.key === "Enter" || e.key === " ") &&
                            linkedTier &&
                            rem > 0
                          ) {
                            e.preventDefault();
                            updateGaQty(linkedTier.id, 1, rem);
                          }
                        }}
                        className="cursor-pointer"
                      >
                        <polygon
                          points={pts}
                          fill={el.color || linkedTier?.colorHex || "#6E1D2B"}
                          fillOpacity={qty > 0 ? 0.92 : 0.25}
                          stroke={qty > 0 ? "#E8B13C" : el.color || "#6E1D2B"}
                          strokeWidth={qty > 0 ? 4 : 2}
                        />
                        <text
                          x={cx}
                          y={cy - 8}
                          textAnchor="middle"
                          fontSize="16"
                          fontWeight="700"
                          fill={qty > 0 ? "#FAF8F5" : "#231A1C"}
                        >
                          {el.label}
                        </text>
                        {linkedTier ? (
                          <text
                            x={cx}
                            y={cy + 14}
                            textAnchor="middle"
                            fontSize="13"
                            fill={qty > 0 ? "#FAF8F5" : "#665A5C"}
                          >
                            {formatIdr(linkedTier.price)} · Sisa {rem}
                            {qty > 0 ? ` · Dipilih: ${qty}` : " (Klik +1)"}
                          </text>
                        ) : null}
                      </g>
                    );
                  }

                  const w = el.width ?? 160;
                  const h = el.height ?? 56;
                  const isStage = el.type === "stage";
                  const isAisle = el.type === "aisle";

                  return (
                    <g key={el.id}>
                      <rect
                        x={el.x}
                        y={el.y}
                        width={w}
                        height={h}
                        rx={isStage ? 14 : 8}
                        fill={
                          isAisle
                            ? "#EFEBE4"
                            : el.color || (isStage ? "#6E1D2B" : "#665A5C")
                        }
                        stroke={isAisle ? "#E4DDD5" : "none"}
                        strokeDasharray={isAisle ? "4 4" : undefined}
                      />
                      <text
                        x={el.x + w / 2}
                        y={el.y + h / 2 + 5}
                        textAnchor="middle"
                        fontSize={isStage ? "15" : "12"}
                        fontWeight="700"
                        fill={isAisle ? "#665A5C" : "#FAF8F5"}
                      >
                        {el.label}
                      </text>
                    </g>
                  );
                })}

                {/* Individual Numbered Seats */}
                {seats.map((seat) => {
                  const tier = tierMap.get(seat.tierId);
                  const isSelected = selectedSeatIds.includes(seat.id);
                  const x = Number(seat.posX);
                  const y = Number(seat.posY);

                  let fill = tier?.colorHex || "#6E1D2B";
                  let textColor = "#FAF8F5";
                  let stroke = "transparent";
                  let strokeWidth = 0;

                  if (isSelected) {
                    fill = "#6E1D2B";
                    stroke = "#E8B13C";
                    strokeWidth = 3.5;
                  } else if (seat.status === "LOCKED") {
                    fill = "#C9C2BA";
                    textColor = "#231A1C";
                  } else if (seat.status === "SOLD" || seat.status === "BLOCKED") {
                    fill = "#E4DDD5";
                    textColor = "#665A5C";
                  }

                  const clickable = seat.status === "AVAILABLE";

                  return (
                    <g
                      key={seat.id}
                      role="button"
                      tabIndex={clickable ? 0 : -1}
                      aria-disabled={!clickable}
                      aria-pressed={isSelected}
                      aria-label={`Kursi ${seat.seatNumber || ""} ${tier?.name || ""} status ${seat.status}`}
                      onClick={() => clickable && toggleSeat(seat)}
                      onKeyDown={(e) => {
                        if (clickable && (e.key === "Enter" || e.key === " ")) {
                          e.preventDefault();
                          toggleSeat(seat);
                        }
                      }}
                      className={clickable ? "cursor-pointer" : "cursor-not-allowed"}
                    >
                      <rect
                        x={x}
                        y={y}
                        width={46}
                        height={38}
                        rx={9}
                        fill={fill}
                        stroke={stroke}
                        strokeWidth={strokeWidth}
                      />
                      <text
                        x={x + 23}
                        y={y + 23}
                        textAnchor="middle"
                        fontSize="11"
                        fontWeight="700"
                        fontFamily="var(--font-jetbrains-mono), monospace"
                        fill={textColor}
                      >
                        {seat.status === "SOLD" ? "✕" : seat.seatNumber || "S"}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          </div>
        </div>
      ) : null}

      {/* Ticket Tiers (General Admission / Standing Zones / Sold Out Waitlist) */}
      <div className="space-y-3">
        <h3 className="text-lg font-semibold text-text-primary">
          {seatingMode === "NONE"
            ? "Pilih Kategori Tiket"
            : nonSeatedTiers.length > 0
              ? "Zona Standing & Kategori Tiket"
              : "Daftar Harga Tier Kursi"}
        </h3>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {tiers.map((tier) => {
            const remaining = Math.max(
              0,
              tier.quota - tier.soldCount - tier.lockedCount
            );
            const saleWindow = getTierSaleWindowState(tier);
            const isSoldOut = remaining <= 0;
            const qty = gaQuantities[tier.id] ?? 0;

            return (
              <div
                key={tier.id}
                className="flex items-center justify-between gap-4 rounded-2xl border border-border-subtle bg-surface p-4"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className="h-3 w-3 shrink-0 rounded-full"
                      style={{ backgroundColor: tier.colorHex }}
                    />
                    <p className="truncate font-semibold text-text-primary">
                      {tier.name}
                    </p>
                  </div>
                  <p className="mt-1 font-mono text-base font-bold text-brand-maroon">
                    {formatIdr(tier.price)}
                  </p>
                  <p className="mt-0.5 text-xs text-text-secondary">
                    {tier.isSeated
                      ? `Kursi bernomor · Sisa ${remaining} dari ${tier.quota}`
                      : `Kuota tersisa ${remaining} dari ${tier.quota}`}
                  </p>
                  {saleWindow.windowLabel ? (
                    <p className="mt-1 text-[11px] text-text-secondary">
                      {saleWindow.windowLabel}
                    </p>
                  ) : null}
                </div>

                {!saleWindow.active ? (
                  <span className="shrink-0 rounded-xl border border-border-subtle bg-surface-alt px-3 py-2 text-xs font-semibold text-text-secondary">
                    {saleWindow.statusLabel}
                  </span>
                ) : isSoldOut ? (
                  <button
                    type="button"
                    onClick={() => {
                      setWaitlistTier(tier);
                      setWlMessage(null);
                    }}
                    className="min-h-11 shrink-0 rounded-xl border border-brand-maroon bg-surface-alt px-3.5 py-2 text-xs font-semibold text-brand-maroon hover:bg-brand-maroon hover:text-surface"
                  >
                    Join Waitlist
                  </button>
                ) : tier.isSeated ? (
                  <span className="shrink-0 rounded-xl bg-surface-alt px-3 py-2 text-xs font-medium text-text-secondary">
                    Pilih di Peta
                  </span>
                ) : (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => updateGaQty(tier.id, -1, remaining)}
                      aria-label={`Kurangi ${tier.name}`}
                      className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-border-subtle bg-surface-alt text-base font-bold text-text-primary hover:border-brand-maroon"
                    >
                      -
                    </button>
                    <span className="min-w-[28px] text-center font-mono text-sm font-bold text-text-primary">
                      {qty}
                    </span>
                    <button
                      type="button"
                      onClick={() => updateGaQty(tier.id, 1, remaining)}
                      aria-label={`Tambah ${tier.name}`}
                      className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-brand-maroon text-base font-bold text-surface hover:bg-brand-maroon-dark"
                    >
                      +
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Checkout & Lock Bar */}
      <form
        onSubmit={handleCheckout}
        className="rounded-3xl border border-border-subtle bg-surface p-5 shadow-warm-md"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-subtle pb-4">
          <div>
            <h3 className="text-base font-bold text-text-primary">
              Ringkasan Pemesanan & Penguncian Kursi
            </h3>
            <p className="mt-0.5 flex items-center gap-1.5 text-xs text-text-secondary">
              <Clock className="h-3.5 w-3.5 text-brand-maroon" />
              <span>
                Kursi terkunci atomik selama {seatLockMinutes} menit saat lanjut ke pembayaran.
              </span>
            </p>
          </div>
          {selectedSeatsList.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {selectedSeatsList.map((s) => (
                <span
                  key={s.id}
                  className="rounded-lg bg-brand-maroon px-2.5 py-1 font-mono text-xs font-semibold text-surface"
                >
                  {s.seatNumber}
                </span>
              ))}
            </div>
          ) : null}
        </div>

        {error ? (
          <div
            role="alert"
            className="mt-4 flex items-center gap-2 rounded-xl border border-status-error/30 bg-status-error/10 px-4 py-3 text-sm text-status-error"
          >
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        ) : null}

        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-text-secondary">
              Nama Peserta
            </span>
            <input
              type="text"
              required
              value={buyerName}
              onChange={(e) => setBuyerName(e.target.value)}
              placeholder="Nama lengkap sesuai identitas"
              className="min-h-11 w-full rounded-xl border border-border-subtle bg-surface-alt px-3 text-sm text-text-primary"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-text-secondary">
              Email E-Ticket
            </span>
            <input
              type="email"
              required
              value={buyerEmail}
              onChange={(e) => setBuyerEmail(e.target.value)}
              placeholder="email@domain.com"
              className="min-h-11 w-full rounded-xl border border-border-subtle bg-surface-alt px-3 text-sm text-text-primary"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-text-secondary">
              WhatsApp (Opsional)
            </span>
            <input
              type="tel"
              value={buyerPhone}
              onChange={(e) => setBuyerPhone(e.target.value)}
              placeholder="+62812..."
              className="min-h-11 w-full rounded-xl border border-border-subtle bg-surface-alt px-3 text-sm text-text-primary"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-text-secondary">
              Kode Promo
            </span>
            <input
              type="text"
              value={promoCode}
              onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
              placeholder="Contoh: SIMFONI20"
              className="min-h-11 w-full rounded-xl border border-border-subtle bg-surface-alt px-3 font-mono text-sm uppercase text-text-primary"
            />
          </label>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-4 border-t border-border-subtle pt-4">
          <div>
            <p className="text-xs text-text-secondary">
              {summary.count} item terpilih · Estimasi total (termasuk fee platform {commissionRate}%)
            </p>
            <p className="font-mono text-xl font-bold text-brand-maroon">
              {formatIdr(summary.total)}
            </p>
          </div>
          <button
            type="submit"
            disabled={submitting || summary.count === 0}
            className="inline-flex min-h-12 items-center justify-center rounded-full bg-brand-maroon px-7 py-3 text-sm font-bold text-surface transition-colors hover:bg-brand-maroon-dark disabled:opacity-50"
          >
            {submitting
              ? "Mengunci Kursi..."
              : !user
                ? "Masuk untuk Checkout"
                : "Lanjut ke Pembayaran"}
          </button>
        </div>
      </form>

      {/* Waitlist Modal */}
      {waitlistTier ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Daftar Waitlist"
          className="fixed inset-0 z-50 flex items-center justify-center bg-text-primary/50 p-4"
        >
          <div className="w-full max-w-md rounded-3xl border border-border-subtle bg-surface p-6 shadow-warm-md">
            <div className="flex items-center gap-2 text-brand-maroon">
              <Users className="h-5 w-5" />
              <h3 className="text-lg font-bold text-text-primary">
                Join Waitlist: {waitlistTier.name}
              </h3>
            </div>
            <p className="mt-1.5 text-sm text-text-secondary">
              Tier ini sedang habis. Masukkan kontak Anda untuk menerima tautan
              klaim otomatis (berlaku 30 menit) begitu kursi tersedia kembali.
            </p>

            {wlMessage ? (
              <div className="mt-4 rounded-xl border border-status-success/30 bg-status-success/10 p-3 text-sm text-status-success">
                {wlMessage}
              </div>
            ) : null}

            <form onSubmit={handleJoinWaitlist} className="mt-4 space-y-3">
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-text-secondary">
                  Email
                </span>
                <input
                  type="email"
                  required
                  value={wlEmail}
                  onChange={(e) => setWlEmail(e.target.value)}
                  className="min-h-11 w-full rounded-xl border border-border-subtle bg-surface-alt px-3 text-sm text-text-primary"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-text-secondary">
                  WhatsApp
                </span>
                <input
                  type="tel"
                  value={wlPhone}
                  onChange={(e) => setWlPhone(e.target.value)}
                  placeholder="+62812..."
                  className="min-h-11 w-full rounded-xl border border-border-subtle bg-surface-alt px-3 text-sm text-text-primary"
                />
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setWaitlistTier(null)}
                  className="min-h-11 rounded-xl border border-border-subtle bg-surface-alt px-4 text-sm font-semibold text-text-primary"
                >
                  Tutup
                </button>
                <button
                  type="submit"
                  disabled={wlBusy}
                  className="min-h-11 rounded-xl bg-brand-maroon px-5 text-sm font-semibold text-surface hover:bg-brand-maroon-dark disabled:opacity-60"
                >
                  {wlBusy ? "Mendaftar..." : "Daftar Antrean"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
