"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import jsQR from "jsqr";
import {
  Camera,
  CameraOff,
  CheckCircle2,
  XCircle,
  Wifi,
  WifiOff,
  QrCode,
} from "lucide-react";

interface ScannableEvent {
  id: string;
  title: string;
  venueName: string | null;
  roleName: string;
  assignedGate: string;
}

interface ScanResultOverlay {
  ok: boolean;
  result: string;
  message: string;
  attendeeName?: string;
  tierName?: string;
  seatLabel?: string | null;
  previousScan?: {
    staffName: string;
    gateName: string | null;
    scannedAt: string;
  } | null;
}

interface ScanHistoryRow {
  id: string;
  scanType: string;
  gateName: string | null;
  result: string;
  scannedAt: string;
  attendeeName: string;
  staffName: string;
}

function playBeep(success: boolean) {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = success ? "sine" : "sawtooth";
    osc.frequency.value = success ? 880 : 220;
    gain.gain.value = 0.15;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    setTimeout(() => {
      osc.stop();
      void ctx.close();
    }, success ? 140 : 280);
  } catch {
    // AudioContext might be blocked in headless browsers
  }
}

export function ScannerClient() {
  const [events, setEvents] = useState<ScannableEvent[]>([]);
  const [selectedEventId, setSelectedEventId] = useState("");
  const [gateName, setGateName] = useState("Gate Utara A");
  const [scanType, setScanType] = useState<"IN" | "OUT">("IN");
  const [manualCode, setManualCode] = useState("");
  const [online, setOnline] = useState(true);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [overlay, setOverlay] = useState<ScanResultOverlay | null>(null);
  const [history, setHistory] = useState<ScanHistoryRow[]>([]);
  const [loading, setLoading] = useState(true);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const cooldownRef = useRef<number>(0);

  useEffect(() => {
    setOnline(navigator.onLine);
    const onUp = () => setOnline(true);
    const onDown = () => setOnline(false);
    window.addEventListener("online", onUp);
    window.addEventListener("offline", onDown);
    return () => {
      window.removeEventListener("online", onUp);
      window.removeEventListener("offline", onDown);
    };
  }, []);

  const loadHistory = useCallback(async (eventId: string) => {
    if (!eventId) return;
    try {
      const res = await fetch(`/api/scanner/history?eventId=${eventId}`, {
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = (await res.json()) as { scans: ScanHistoryRow[] };
      setHistory(data.scans);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    async function init() {
      setLoading(true);
      try {
        const res = await fetch("/api/scanner/events", { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as { events: ScannableEvent[] };
        setEvents(data.events);
        const first = data.events[0];
        if (first) {
          setSelectedEventId(first.id);
          setGateName(first.assignedGate || "Gate Utama");
          await loadHistory(first.id);
        }
      } finally {
        setLoading(false);
      }
    }
    void init();
  }, [loadHistory]);

  const verifyPayload = useCallback(
    async (payload: string) => {
      if (!online) {
        setOverlay({
          ok: false,
          result: "OFFLINE",
          message:
            "Perangkat sedang offline. Web Scanner wajib online untuk mencegah duplikat lintas gate.",
        });
        return;
      }
      if (!selectedEventId || !payload.trim()) return;

      setVerifying(true);
      try {
        const res = await fetch("/api/scanner/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            eventId: selectedEventId,
            qrPayload: payload.trim(),
            scanType,
            gateName,
          }),
        });
        const data = await res.json();
        const isOk = res.ok && data.result === "SUCCESS";
        playBeep(isOk);
        setOverlay({
          ok: isOk,
          result: data.result || (isOk ? "SUCCESS" : "ERROR"),
          message: data.message || data.error || "Hasil pemindaian diterima.",
          attendeeName: data.attendeeName,
          tierName: data.tierName,
          seatLabel: data.seatLabel,
          previousScan: data.previousScan,
        });
        setManualCode("");
        await loadHistory(selectedEventId);
      } finally {
        setVerifying(false);
      }
    },
    [online, selectedEventId, scanType, gateName, loadHistory]
  );

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCameraActive(false);
  }, []);

  async function startCamera() {
    setCameraError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraActive(true);
    } catch {
      setCameraError(
        "Kamera tidak dapat diakses di browser ini. Gunakan input kode QR manual di bawah."
      );
    }
  }

  // Decode video frames continuously with jsQR when camera is active
  useEffect(() => {
    if (!cameraActive) return;
    let rafId = 0;

    const tick = () => {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (video && canvas && video.readyState === video.HAVE_ENOUGH_DATA) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const code = jsQR(imageData.data, imageData.width, imageData.height);
          if (code?.data && Date.now() - cooldownRef.current > 2500) {
            cooldownRef.current = Date.now();
            void verifyPayload(code.data);
          }
        }
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [cameraActive, verifyPayload]);

  useEffect(() => {
    return () => stopCamera();
  }, [stopCamera]);

  if (loading) {
    return (
      <div className="rounded-3xl border border-border-subtle bg-surface p-8 text-sm text-text-secondary">
        Memuat penugasan Web Scanner panitia...
      </div>
    );
  }

  if (events.length === 0) {
    return (
      <div className="rounded-3xl border border-border-subtle bg-surface p-8 text-center">
        <h2 className="text-lg font-bold text-text-primary">
          Tidak ada event yang ditugaskan untuk akun ini
        </h2>
        <p className="mt-1 text-sm text-text-secondary">
          Masuk menggunakan akun Panitia (contoh: scanner@ticketiki.com) atau
          akun Organizer pemilik event.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Online / Offline Banner */}
      <div
        className={`flex items-center justify-between rounded-2xl border px-4 py-3 text-xs font-semibold ${
          online
            ? "border-status-success/30 bg-status-success/10 text-status-success"
            : "border-status-error/30 bg-status-error/10 text-status-error"
        }`}
      >
        <span className="inline-flex items-center gap-2">
          {online ? <Wifi className="h-4 w-4" /> : <WifiOff className="h-4 w-4" />}
          {online
            ? "Online Mode Aktif (Anti-Duplikat Lintas Gate & Audit Real-Time)"
            : "Offline: Pemindaian dihentikan sampai koneksi pulih"}
        </span>
        <span className="font-mono">{scanType === "IN" ? "MODE: CHECK-IN" : "MODE: CHECK-OUT"}</span>
      </div>

      {/* Controls */}
      <div className="grid grid-cols-1 gap-4 rounded-3xl border border-border-subtle bg-surface p-5 md:grid-cols-3">
        <label className="block">
          <span className="mb-1 block text-xs font-semibold text-text-secondary">
            Event Aktif
          </span>
          <select
            value={selectedEventId}
            onChange={(e) => {
              const nextId = e.target.value;
              setSelectedEventId(nextId);
              const ev = events.find((x) => x.id === nextId);
              if (ev) setGateName(ev.assignedGate);
              void loadHistory(nextId);
            }}
            className="min-h-11 w-full rounded-xl border border-border-subtle bg-surface-alt px-3 text-sm text-text-primary"
          >
            {events.map((ev) => (
              <option key={ev.id} value={ev.id}>
                {ev.title} ({ev.roleName})
              </option>
            ))}
          </select>
        </label>

        <label className="block">
          <span className="mb-1 block text-xs font-semibold text-text-secondary">
            Pos Jaga / Gate
          </span>
          <input
            type="text"
            value={gateName}
            onChange={(e) => setGateName(e.target.value)}
            className="min-h-11 w-full rounded-xl border border-border-subtle bg-surface-alt px-3 text-sm text-text-primary"
          />
        </label>

        <div>
          <span className="mb-1 block text-xs font-semibold text-text-secondary">
            Arah Pemindaian (Re-Entry)
          </span>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setScanType("IN")}
              className={`min-h-11 rounded-xl text-sm font-bold transition-colors ${
                scanType === "IN"
                  ? "bg-brand-maroon text-surface"
                  : "border border-border-subtle bg-surface-alt text-text-primary"
              }`}
            >
              Check-IN
            </button>
            <button
              type="button"
              onClick={() => setScanType("OUT")}
              className={`min-h-11 rounded-xl text-sm font-bold transition-colors ${
                scanType === "OUT"
                  ? "bg-brand-maroon text-surface"
                  : "border border-border-subtle bg-surface-alt text-text-primary"
              }`}
            >
              Check-OUT
            </button>
          </div>
        </div>
      </div>

      {/* Camera Viewport + Manual Fallback */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="overflow-hidden rounded-3xl border border-border-subtle bg-surface p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-text-primary">
              Kamera QR Scanner
            </h2>
            <button
              type="button"
              onClick={() => (cameraActive ? stopCamera() : void startCamera())}
              className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-brand-maroon px-4 text-xs font-semibold text-surface hover:bg-brand-maroon-dark"
            >
              {cameraActive ? (
                <>
                  <CameraOff className="h-4 w-4" /> Matikan Kamera
                </>
              ) : (
                <>
                  <Camera className="h-4 w-4" /> Aktifkan Kamera
                </>
              )}
            </button>
          </div>

          <div className="relative mt-4 aspect-[4/3] w-full overflow-hidden rounded-2xl bg-text-primary">
            <video
              ref={videoRef}
              playsInline
              muted
              className="h-full w-full object-cover"
            />
            <canvas ref={canvasRef} className="hidden" />

            {/* Maroon & Gold Reticle Frame */}
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="h-48 w-48 rounded-2xl border-4 border-accent-gold shadow-warm-md" />
            </div>

            {!cameraActive ? (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-text-primary/85 p-6 text-center text-surface">
                <QrCode className="h-10 w-10 text-accent-gold" />
                <p className="mt-2 text-sm font-semibold">
                  Klik Aktifkan Kamera untuk memindai QR E-Ticket
                </p>
                {cameraError ? (
                  <p className="mt-2 text-xs text-accent-gold">{cameraError}</p>
                ) : null}
              </div>
            ) : null}
          </div>

          {/* Manual QR Payload Input Fallback */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void verifyPayload(manualCode);
            }}
            className="mt-4 flex gap-2"
          >
            <input
              type="text"
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              placeholder="Tempel kode QR manual (ticketId.signature)..."
              className="min-h-11 flex-1 rounded-xl border border-border-subtle bg-surface-alt px-3 font-mono text-xs text-text-primary"
            />
            <button
              type="submit"
              disabled={verifying || !manualCode.trim() || !online}
              className="min-h-11 rounded-xl bg-accent-gold px-5 text-xs font-bold text-text-primary hover:brightness-95 disabled:opacity-50"
            >
              {verifying ? "Cek..." : "Verifikasi"}
            </button>
          </form>
        </div>

        {/* Live Scan Result + Audit Feed */}
        <div className="space-y-4">
          {overlay ? (
            <div
              role="status"
              className={`rounded-3xl p-6 text-surface shadow-warm-md ${
                overlay.ok ? "bg-status-success" : "bg-status-error"
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  {overlay.ok ? (
                    <CheckCircle2 className="h-8 w-8 shrink-0" />
                  ) : (
                    <XCircle className="h-8 w-8 shrink-0" />
                  )}
                  <div>
                    <p className="font-mono text-xs font-bold uppercase tracking-wider opacity-90">
                      {overlay.result}
                    </p>
                    <h3 className="text-lg font-bold">{overlay.message}</h3>
                  </div>
                </div>
              </div>

              {overlay.attendeeName ? (
                <div className="mt-4 rounded-2xl bg-text-primary/20 p-3.5 text-sm">
                  <p className="font-bold">{overlay.attendeeName}</p>
                  <p className="text-xs opacity-90">
                    {overlay.tierName}
                    {overlay.seatLabel ? ` · Kursi ${overlay.seatLabel}` : ""}
                  </p>
                </div>
              ) : null}
            </div>
          ) : (
            <div className="rounded-3xl border border-border-subtle bg-surface p-6 text-sm text-text-secondary">
              Hasil verifikasi tiket (layar hijau VALID atau merah DUPLIKAT /
              REFUNDED) akan tampil instan di sini.
            </div>
          )}

          {/* Recent Scan Log */}
          <div className="rounded-3xl border border-border-subtle bg-surface p-5">
            <h3 className="text-sm font-bold text-text-primary">
              Riwayat Scan Gate Terbaru
            </h3>
            {history.length === 0 ? (
              <p className="mt-3 text-xs text-text-secondary">
                Belum ada pemindaian pada event ini.
              </p>
            ) : (
              <ul className="mt-3 max-h-72 divide-y divide-border-subtle overflow-y-auto text-xs">
                {history.map((row) => (
                  <li
                    key={row.id}
                    className="flex items-center justify-between gap-3 py-2.5"
                  >
                    <div>
                      <p className="font-semibold text-text-primary">
                        {row.attendeeName}{" "}
                        <span className="font-mono text-text-secondary">
                          [{row.scanType}]
                        </span>
                      </p>
                      <p className="text-text-secondary">
                        Oleh {row.staffName} · {row.gateName || "Gate"}
                      </p>
                    </div>
                    <div className="text-right">
                      <span
                        className={`inline-block rounded-md px-2 py-0.5 font-mono text-[10px] font-bold ${
                          row.result === "SUCCESS"
                            ? "bg-status-success/15 text-status-success"
                            : "bg-status-error/15 text-status-error"
                        }`}
                      >
                        {row.result}
                      </span>
                      <p className="mt-0.5 font-mono text-[10px] text-text-secondary">
                        {new Date(row.scannedAt).toLocaleTimeString("id-ID")}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
