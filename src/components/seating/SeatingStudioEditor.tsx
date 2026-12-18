"use client";

import { useState } from "react";
import { Grid3X3, Shapes, Plus, Save, Trash2 } from "lucide-react";
import type { VenueCanvasElement } from "@/db/schema";

interface EditorTier {
  id: string;
  name: string;
  colorHex: string;
  price: string;
  quota: number;
  isSeated: boolean;
}

interface EditorSeat {
  id?: string;
  tierId: string;
  zoneName: string | null;
  rowLabel: string | null;
  seatNumber: string | null;
  posX: number;
  posY: number;
  isAccessible: boolean;
  status: "AVAILABLE" | "LOCKED" | "SOLD" | "BLOCKED";
}

interface SeatingStudioEditorProps {
  eventId: string;
  initialMode: "NONE" | "GRID" | "CANVAS" | "HYBRID";
  allowAdvancedSeating: boolean;
  tiers: EditorTier[];
  initialElements: VenueCanvasElement[];
  initialSeats: EditorSeat[];
  canvasWidth: number;
  canvasHeight: number;
}

export function SeatingStudioEditor({
  eventId,
  initialMode,
  allowAdvancedSeating,
  tiers,
  initialElements,
  initialSeats,
  canvasWidth,
  canvasHeight,
}: SeatingStudioEditorProps) {
  const [mode, setMode] = useState(initialMode);
  const [elements, setElements] = useState<VenueCanvasElement[]>(initialElements);
  const [seats, setSeats] = useState<EditorSeat[]>(initialSeats);
  const [activeTierId, setActiveTierId] = useState(tiers[0]?.id ?? "");

  // Grid generator controls
  const [rowsCount, setRowsCount] = useState(4);
  const [colsCount, setColsCount] = useState(8);
  const [aisleAfterCol, setAisleAfterCol] = useState(4);
  const [startY, setStartY] = useState(150);
  const [zoneLabel, setZoneLabel] = useState("Main Hall");

  // Polygon standing zone generator controls
  const [polyLabel, setPolyLabel] = useState("Standing Zone");
  const [polyCapacity, setPolyCapacity] = useState(100);

  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const tierMap = new Map(tiers.map((t) => [t.id, t]));

  function generateGridSeats() {
    if (!activeTierId) {
      setErr("Buat minimal 1 tier tiket sebelum generate kursi.");
      return;
    }
    setErr(null);
    const immutableSeats = seats.filter(
      (s) => s.status === "SOLD" || s.status === "LOCKED"
    );
    const generated: EditorSeat[] = [...immutableSeats];
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

    for (let r = 0; r < rowsCount; r++) {
      const rowLabel = alphabet[r] || `R${r + 1}`;
      for (let c = 1; c <= colsCount; c++) {
        const seatNumber = `${rowLabel}${c}`;
        if (immutableSeats.some((s) => s.seatNumber === seatNumber)) continue;
        const aisleGap = aisleAfterCol > 0 && c > aisleAfterCol ? 52 : 0;
        generated.push({
          tierId: activeTierId,
          zoneName: zoneLabel,
          rowLabel,
          seatNumber,
          posX: 140 + (c - 1) * 60 + aisleGap,
          posY: startY + r * 62,
          isAccessible: r === rowsCount - 1 && (c === 1 || c === colsCount),
          status: "AVAILABLE",
        });
      }
    }
    setSeats(generated);
    if (mode === "NONE") setMode("GRID");
  }

  function addStageElement() {
    setElements((prev) => [
      ...prev,
      {
        id: `stage-${Date.now().toString(36)}`,
        type: "stage",
        label: "MAIN STAGE",
        x: 240,
        y: 30,
        width: 520,
        height: 70,
        color: "#6E1D2B",
      },
    ]);
  }

  function addPolygonZone() {
    const tier = tierMap.get(activeTierId);
    const offset = (elements.filter((e) => e.type === "zone_polygon").length % 3) * 180;
    setElements((prev) => [
      ...prev,
      {
        id: `zone-${Date.now().toString(36)}`,
        type: "zone_polygon",
        label: polyLabel || tier?.name || "Standing Zone",
        x: 160 + offset,
        y: 140,
        points: [
          { x: 160 + offset, y: 140 },
          { x: 460 + offset, y: 140 },
          { x: 440 + offset, y: 310 },
          { x: 180 + offset, y: 310 },
        ],
        color: tier?.colorHex || "#E8B13C",
        tierId: activeTierId || undefined,
        capacity: polyCapacity,
      },
    ]);
    if (mode === "NONE" || mode === "GRID") {
      setMode(seats.length > 0 ? "HYBRID" : "CANVAS");
    }
  }

  function toggleSeatBlocked(index: number) {
    setSeats((prev) =>
      prev.map((s, idx) => {
        if (idx !== index) return s;
        if (s.status === "SOLD" || s.status === "LOCKED") return s;
        return {
          ...s,
          status: s.status === "BLOCKED" ? "AVAILABLE" : "BLOCKED",
        };
      })
    );
  }

  async function saveSeating() {
    setSaving(true);
    setMsg(null);
    setErr(null);
    try {
      const res = await fetch(`/api/organizer/events/${eventId}/seating`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          seatingMode: mode,
          canvasWidth,
          canvasHeight,
          elements,
          seats: seats
            .filter((s) => s.status !== "SOLD" && s.status !== "LOCKED")
            .map((s) => ({
              id: s.id,
              tierId: s.tierId,
              zoneName: s.zoneName,
              rowLabel: s.rowLabel,
              seatNumber: s.seatNumber,
              posX: s.posX,
              posY: s.posY,
              isAccessible: s.isAccessible,
              status: s.status === "BLOCKED" ? "BLOCKED" : "AVAILABLE",
            })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErr(data.error || "Gagal menyimpan denah kursi.");
        return;
      }
      setMsg(
        `Denah (${mode}) tersimpan dengan ${data.seatCount} kursi bernomor dan ${elements.length} elemen venue.`
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border-subtle bg-surface p-4">
        <div>
          <h2 className="text-base font-bold text-text-primary">
            Custom Seating Studio (Grid / 2D Canvas / Hybrid)
          </h2>
          <p className="text-xs text-text-secondary">
            Bangun matriks baris-kolom + lorong atau gambar zona poligon 2D. Kursi yang sudah SOLD/LOCKED otomatis dilindungi.
          </p>
        </div>
        <button
          type="button"
          disabled={saving}
          onClick={() => void saveSeating()}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand-maroon px-5 text-xs font-bold text-surface hover:bg-brand-maroon-dark disabled:opacity-50"
        >
          <Save className="h-4 w-4" />
          {saving ? "Menyimpan..." : "Simpan Denah Kursi"}
        </button>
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

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Controls */}
        <div className="space-y-4 rounded-2xl border border-border-subtle bg-surface p-4 lg:col-span-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-text-secondary">
              Mode Seating
            </p>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {(["NONE", "GRID", "CANVAS", "HYBRID"] as const).map((m) => {
                const locked =
                  (m === "CANVAS" || m === "HYBRID") && !allowAdvancedSeating;
                return (
                  <button
                    key={m}
                    type="button"
                    disabled={locked}
                    onClick={() => setMode(m)}
                    className={`min-h-10 rounded-xl border text-xs font-bold transition-colors ${
                      mode === m
                        ? "border-brand-maroon bg-brand-maroon text-surface"
                        : "border-border-subtle bg-surface-alt text-text-primary"
                    } disabled:opacity-40`}
                  >
                    {m}
                    {locked ? " (Pro)" : ""}
                  </button>
                );
              })}
            </div>
          </div>

          <label className="block text-xs">
            <span className="font-semibold text-text-secondary">
              Tier Aktif untuk Kursi / Zona
            </span>
            <select
              value={activeTierId}
              onChange={(e) => setActiveTierId(e.target.value)}
              className="mt-1 min-h-10 w-full rounded-xl border border-border-subtle bg-surface-alt px-3 text-sm text-text-primary"
            >
              {tiers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.colorHex})
                </option>
              ))}
            </select>
          </label>

          {/* Grid Generator */}
          <div className="space-y-2.5 rounded-xl border border-border-subtle bg-surface-alt p-3.5 text-xs">
            <p className="flex items-center gap-1.5 font-bold text-text-primary">
              <Grid3X3 className="h-4 w-4 text-brand-maroon" />
              Generator Grid / Matrix
            </p>
            <div className="grid grid-cols-2 gap-2">
              <label>
                <span className="text-text-secondary">Baris</span>
                <input
                  type="number"
                  min={1}
                  max={26}
                  value={rowsCount}
                  onChange={(e) => setRowsCount(Number(e.target.value))}
                  className="mt-1 min-h-9 w-full rounded-lg border border-border-subtle bg-surface px-2.5"
                />
              </label>
              <label>
                <span className="text-text-secondary">Kolom</span>
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={colsCount}
                  onChange={(e) => setColsCount(Number(e.target.value))}
                  className="mt-1 min-h-9 w-full rounded-lg border border-border-subtle bg-surface px-2.5"
                />
              </label>
              <label>
                <span className="text-text-secondary">Lorong setelah kol.</span>
                <input
                  type="number"
                  min={0}
                  max={20}
                  value={aisleAfterCol}
                  onChange={(e) => setAisleAfterCol(Number(e.target.value))}
                  className="mt-1 min-h-9 w-full rounded-lg border border-border-subtle bg-surface px-2.5"
                />
              </label>
              <label>
                <span className="text-text-secondary">Posisi Y awal</span>
                <input
                  type="number"
                  min={100}
                  max={600}
                  value={startY}
                  onChange={(e) => setStartY(Number(e.target.value))}
                  className="mt-1 min-h-9 w-full rounded-lg border border-border-subtle bg-surface px-2.5"
                />
              </label>
            </div>
            <input
              type="text"
              value={zoneLabel}
              onChange={(e) => setZoneLabel(e.target.value)}
              placeholder="Nama Zona (mis. Orchestra)"
              className="min-h-9 w-full rounded-lg border border-border-subtle bg-surface px-2.5"
            />
            <button
              type="button"
              onClick={generateGridSeats}
              className="min-h-10 w-full rounded-xl bg-brand-maroon text-xs font-bold text-surface hover:bg-brand-maroon-dark"
            >
              Generate {rowsCount * colsCount} Kursi Grid
            </button>
          </div>

          {/* 2D Canvas Elements */}
          <div className="space-y-2.5 rounded-xl border border-border-subtle bg-surface-alt p-3.5 text-xs">
            <p className="flex items-center gap-1.5 font-bold text-text-primary">
              <Shapes className="h-4 w-4 text-brand-maroon" />
              Elemen 2D Canvas & Standing Zone
            </p>
            <input
              type="text"
              value={polyLabel}
              onChange={(e) => setPolyLabel(e.target.value)}
              placeholder="Label Zona Standing"
              className="min-h-9 w-full rounded-lg border border-border-subtle bg-surface px-2.5"
            />
            <input
              type="number"
              min={10}
              value={polyCapacity}
              onChange={(e) => setPolyCapacity(Number(e.target.value))}
              placeholder="Kapasitas Zona"
              className="min-h-9 w-full rounded-lg border border-border-subtle bg-surface px-2.5"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={addStageElement}
                className="inline-flex min-h-9 flex-1 items-center justify-center gap-1 rounded-lg border border-border-subtle bg-surface font-semibold text-text-primary hover:border-brand-maroon"
              >
                <Plus className="h-3.5 w-3.5" /> Stage
              </button>
              <button
                type="button"
                disabled={!allowAdvancedSeating}
                onClick={addPolygonZone}
                className="inline-flex min-h-9 flex-1 items-center justify-center gap-1 rounded-lg bg-accent-gold font-bold text-text-primary disabled:opacity-40"
              >
                <Plus className="h-3.5 w-3.5" /> Poligon Zona
              </button>
            </div>
            {elements.length > 0 ? (
              <ul className="space-y-1 pt-2">
                {elements.map((el) => (
                  <li
                    key={el.id}
                    className="flex items-center justify-between rounded-lg bg-surface px-2.5 py-1.5"
                  >
                    <span className="truncate font-medium">
                      {el.label} ({el.type})
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setElements((prev) => prev.filter((x) => x.id !== el.id))
                      }
                      aria-label={`Hapus elemen ${el.label}`}
                      className="text-status-error"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        </div>

        {/* Live Interactive Canvas Preview */}
        <div className="rounded-2xl border border-border-subtle bg-surface p-4 lg:col-span-8">
          <div className="mb-3 flex items-center justify-between text-xs text-text-secondary">
            <span>
              Pratinjau Kanvas ({canvasWidth}×{canvasHeight}) · {seats.length} kursi bernomor
            </span>
            <span>Klik kursi untuk toggle AVAILABLE / BLOCKED</span>
          </div>
          <div className="overflow-auto rounded-2xl border border-border-subtle bg-canvas p-3">
            <svg
              viewBox={`0 0 ${canvasWidth} ${canvasHeight}`}
              className="h-auto w-full min-w-[600px]"
            >
              <rect
                x={0}
                y={0}
                width={canvasWidth}
                height={canvasHeight}
                fill="#F4F1EC"
              />
              {elements.map((el) => {
                if (el.type === "zone_polygon" && el.points) {
                  const pts = el.points.map((p) => `${p.x},${p.y}`).join(" ");
                  const cx =
                    el.points.reduce((s, p) => s + p.x, 0) / el.points.length;
                  const cy =
                    el.points.reduce((s, p) => s + p.y, 0) / el.points.length;
                  return (
                    <g key={el.id}>
                      <polygon
                        points={pts}
                        fill={el.color || "#E8B13C"}
                        fillOpacity={0.28}
                        stroke={el.color || "#6E1D2B"}
                        strokeWidth={2}
                      />
                      <text
                        x={cx}
                        y={cy}
                        textAnchor="middle"
                        fontSize="14"
                        fontWeight="700"
                        fill="#231A1C"
                      >
                        {el.label}
                      </text>
                    </g>
                  );
                }
                const w = el.width ?? 160;
                const h = el.height ?? 56;
                return (
                  <g key={el.id}>
                    <rect
                      x={el.x}
                      y={el.y}
                      width={w}
                      height={h}
                      rx={10}
                      fill={el.color || "#6E1D2B"}
                    />
                    <text
                      x={el.x + w / 2}
                      y={el.y + h / 2 + 5}
                      textAnchor="middle"
                      fontSize="13"
                      fontWeight="700"
                      fill="#FAF8F5"
                    >
                      {el.label}
                    </text>
                  </g>
                );
              })}

              {seats.map((s, idx) => {
                const tier = tierMap.get(s.tierId);
                const fill =
                  s.status === "SOLD"
                    ? "#E4DDD5"
                    : s.status === "LOCKED"
                      ? "#C9C2BA"
                      : s.status === "BLOCKED"
                        ? "#665A5C"
                        : tier?.colorHex || "#6E1D2B";
                return (
                  <g
                    key={s.id || `${s.seatNumber}-${idx}`}
                    onClick={() => toggleSeatBlocked(idx)}
                    className="cursor-pointer"
                  >
                    <rect
                      x={s.posX}
                      y={s.posY}
                      width={46}
                      height={38}
                      rx={8}
                      fill={fill}
                    />
                    <text
                      x={s.posX + 23}
                      y={s.posY + 23}
                      textAnchor="middle"
                      fontSize="10"
                      fontWeight="700"
                      fontFamily="var(--font-jetbrains-mono), monospace"
                      fill={s.status === "SOLD" ? "#665A5C" : "#FAF8F5"}
                    >
                      {s.status === "BLOCKED" ? "BLK" : s.seatNumber || "S"}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </div>
      </div>
    </div>
  );
}
