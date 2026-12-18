"use client";

import { useEffect, useRef } from "react";
import { ExternalLink, MapPin } from "lucide-react";

interface EventLocationMapProps {
  venueName: string;
  address: string;
  city: string | null;
  lat: number;
  lng: number;
}

export function EventLocationMap({
  venueName,
  address,
  city,
  lat,
  lng,
}: EventLocationMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<import("leaflet").Map | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function mount() {
      if (!containerRef.current || mapRef.current) return;
      const L = await import("leaflet");
      if (cancelled || !containerRef.current) return;

      const map = L.map(containerRef.current, {
        center: [lat, lng],
        zoom: 15,
        scrollWheelZoom: false,
      });

      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "&copy; OpenStreetMap contributors",
        maxZoom: 19,
      }).addTo(map);

      const pinIcon = L.divIcon({
        className: "ticketiki-map-pin",
        html: `<div style="width:28px;height:28px;border-radius:9999px;background:#6E1D2B;border:3px solid #E8B13C;box-shadow:0 4px 12px rgba(35,26,28,0.35);display:flex;align-items:center;justify-content:center;"><div style="width:8px;height:8px;border-radius:9999px;background:#FAF8F5;"></div></div>`,
        iconSize: [28, 28],
        iconAnchor: [14, 14],
      });

      L.marker([lat, lng], { icon: pinIcon })
        .addTo(map)
        .bindPopup(`<strong>${venueName}</strong><br/>${address}`);

      mapRef.current = map;
    }
    void mount();
    return () => {
      cancelled = true;
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, [lat, lng, venueName, address]);

  const gmapsUrl = `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
  const osmUrl = `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=16/${lat}/${lng}`;

  return (
    <div className="space-y-3">
      <div
        ref={containerRef}
        className="h-64 w-full overflow-hidden rounded-2xl border border-border-subtle"
        aria-label={`Peta lokasi ${venueName}`}
      />
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="space-y-0.5">
          <p className="flex items-center gap-1.5 font-semibold text-text-primary">
            <MapPin className="h-3.5 w-3.5 text-brand-maroon" />
            <span>
              {venueName}
              {city ? `, ${city}` : ""}
            </span>
          </p>
          <p className="text-text-secondary">{address}</p>
          <p className="font-mono text-[11px] text-text-secondary">
            GPS: {lat.toFixed(5)}, {lng.toFixed(5)}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <a
            href={gmapsUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-brand-maroon px-3.5 font-semibold text-surface hover:bg-brand-maroon-dark"
          >
            <span>Buka Google Maps</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
          <a
            href={osmUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-border-subtle bg-surface-alt px-3.5 font-semibold text-text-primary hover:border-brand-maroon"
          >
            <span>OpenStreetMap</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      </div>
    </div>
  );
}
