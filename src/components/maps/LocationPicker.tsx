"use client";

import { useEffect, useRef, useState } from "react";
import { MapPin, Search, LocateFixed, Loader2 } from "lucide-react";

export interface PickedLocation {
  venueName: string;
  venueAddress: string;
  city: string;
  lat: number | null;
  lng: number | null;
}

interface SearchSuggestion {
  venueName: string;
  displayName: string;
  city: string;
  lat: number;
  lng: number;
}

interface LocationPickerProps {
  value: PickedLocation;
  onChange: (next: PickedLocation) => void;
}

const DEFAULT_CENTER: [number, number] = [-6.2088, 106.8456]; // Jakarta

export function LocationPicker({ value, onChange }: LocationPickerProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<import("leaflet").Map | null>(null);
  const markerRef = useRef<import("leaflet").Marker | null>(null);
  const onChangeRef = useRef(onChange);
  const valueRef = useRef(value);
  onChangeRef.current = onChange;
  valueRef.current = value;

  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<SearchSuggestion[]>([]);
  const [searching, setSearching] = useState(false);
  const [locating, setLocating] = useState(false);
  const [geoMessage, setGeoMessage] = useState<string | null>(null);

  // Debounced live location search
  useEffect(() => {
    if (query.trim().length < 2) {
      setSuggestions([]);
      return;
    }
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await fetch(
          `/api/maps/search?q=${encodeURIComponent(query.trim())}`
        );
        if (res.ok) {
          const data = (await res.json()) as { results: SearchSuggestion[] };
          setSuggestions(data.results);
        }
      } finally {
        setSearching(false);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [query]);

  async function reverseGeocode(lat: number, lng: number) {
    try {
      const res = await fetch(`/api/maps/reverse?lat=${lat}&lng=${lng}`);
      if (!res.ok) return;
      const data = (await res.json()) as {
        venueName: string;
        address: string;
        city: string;
      };
      onChangeRef.current({
        venueName: valueRef.current.venueName || data.venueName || "Venue Pilihan",
        venueAddress: data.address || valueRef.current.venueAddress,
        city: data.city || valueRef.current.city,
        lat,
        lng,
      });
    } catch {
      onChangeRef.current({ ...valueRef.current, lat, lng });
    }
  }

  // Initialize Leaflet interactively on client only
  useEffect(() => {
    let cancelled = false;
    async function initMap() {
      if (!mapContainerRef.current || mapInstanceRef.current) return;
      const L = await import("leaflet");
      if (cancelled || !mapContainerRef.current) return;

      const startLat = valueRef.current.lat ?? DEFAULT_CENTER[0];
      const startLng = valueRef.current.lng ?? DEFAULT_CENTER[1];

      const map = L.map(mapContainerRef.current, {
        center: [startLat, startLng],
        zoom: valueRef.current.lat !== null ? 15 : 11,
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

      const marker = L.marker([startLat, startLng], {
        draggable: true,
        icon: pinIcon,
      }).addTo(map);

      marker.on("dragend", () => {
        const pos = marker.getLatLng();
        onChangeRef.current({
          ...valueRef.current,
          lat: Number(pos.lat.toFixed(6)),
          lng: Number(pos.lng.toFixed(6)),
        });
        void reverseGeocode(Number(pos.lat.toFixed(6)), Number(pos.lng.toFixed(6)));
      });

      map.on("click", (e) => {
        const lat = Number(e.latlng.lat.toFixed(6));
        const lng = Number(e.latlng.lng.toFixed(6));
        marker.setLatLng([lat, lng]);
        onChangeRef.current({ ...valueRef.current, lat, lng });
        void reverseGeocode(lat, lng);
      });

      mapInstanceRef.current = map;
      markerRef.current = marker;
    }

    void initMap();
    return () => {
      cancelled = true;
      mapInstanceRef.current?.remove();
      mapInstanceRef.current = null;
      markerRef.current = null;
    };
  }, []);

  // Sync map marker when external value lat/lng changes (e.g., from suggestion click)
  useEffect(() => {
    if (
      mapInstanceRef.current &&
      markerRef.current &&
      value.lat !== null &&
      value.lng !== null
    ) {
      markerRef.current.setLatLng([value.lat, value.lng]);
      mapInstanceRef.current.setView([value.lat, value.lng], 15, {
        animate: true,
      });
    }
  }, [value.lat, value.lng]);

  function selectSuggestion(item: SearchSuggestion) {
    onChange({
      venueName: item.venueName,
      venueAddress: item.displayName,
      city: item.city,
      lat: Number(item.lat.toFixed(6)),
      lng: Number(item.lng.toFixed(6)),
    });
    setQuery(item.venueName);
    setSuggestions([]);
    setGeoMessage(`Pin lokasi ditempatkan di ${item.venueName}.`);
  }

  function handleUseMyLocation() {
    if (!navigator.geolocation) {
      setGeoMessage("Browser tidak mendukung geolokasi GPS.");
      return;
    }
    setLocating(true);
    setGeoMessage(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        onChange({ ...value, lat, lng });
        void reverseGeocode(lat, lng);
        setGeoMessage("Lokasi perangkat berhasil dideteksi.");
        setLocating(false);
      },
      () => {
        setGeoMessage(
          "Akses lokasi ditolak. Cari nama venue atau klik langsung di peta."
        );
        setLocating(false);
      },
      { timeout: 6000 }
    );
  }

  return (
    <div className="space-y-3 rounded-2xl border border-border-subtle bg-surface-alt p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-xs font-bold text-text-primary">
          <MapPin className="h-4 w-4 text-brand-maroon" />
          Live Location Picker (OpenStreetMap)
        </p>
        <button
          type="button"
          disabled={locating}
          onClick={handleUseMyLocation}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border-subtle bg-surface px-2.5 text-xs font-semibold text-text-primary hover:border-brand-maroon disabled:opacity-50"
        >
          {locating ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <LocateFixed className="h-3.5 w-3.5 text-brand-maroon" />
          )}
          <span>Lokasi Saya</span>
        </button>
      </div>

      {/* Live Search Input */}
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-secondary" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Cari gedung, stadion, atau alamat (mis. GBK, JCC, Eldorado)..."
          aria-label="Cari lokasi venue di peta"
          className="min-h-10 w-full rounded-xl border border-border-subtle bg-surface pl-9 pr-9 text-xs text-text-primary placeholder:text-text-secondary"
        />
        {searching ? (
          <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-brand-maroon" />
        ) : null}

        {suggestions.length > 0 ? (
          <ul
            role="listbox"
            className="absolute z-[500] mt-1 max-h-52 w-full overflow-y-auto rounded-xl border border-border-subtle bg-surface shadow-warm-md"
          >
            {suggestions.map((item, idx) => (
              <li key={`${item.lat}-${item.lng}-${idx}`}>
                <button
                  type="button"
                  onClick={() => selectSuggestion(item)}
                  className="flex w-full items-start gap-2 border-b border-border-subtle px-3 py-2.5 text-left text-xs last:border-b-0 hover:bg-surface-alt"
                >
                  <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-maroon" />
                  <span className="min-w-0">
                    <strong className="block truncate text-text-primary">
                      {item.venueName}
                    </strong>
                    <span className="block truncate text-text-secondary">
                      {item.displayName}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      {/* Interactive Leaflet Map Canvas */}
      <div
        ref={mapContainerRef}
        className="h-56 w-full overflow-hidden rounded-xl border border-border-subtle"
        aria-label="Peta interaktif pemilihan titik lokasi venue"
      />

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <label className="block text-xs">
          <span className="font-semibold text-text-secondary">
            Alamat Lengkap Venue
          </span>
          <input
            type="text"
            value={value.venueAddress}
            onChange={(e) =>
              onChange({ ...value, venueAddress: e.target.value })
            }
            placeholder="Klik peta atau ketik alamat lengkap..."
            className="mt-1 min-h-9 w-full rounded-lg border border-border-subtle bg-surface px-2.5 text-xs text-text-primary"
          />
        </label>
        <div className="grid grid-cols-2 gap-2 text-xs">
          <label className="block">
            <span className="font-semibold text-text-secondary">Latitude</span>
            <input
              type="number"
              step="any"
              value={value.lat ?? ""}
              onChange={(e) =>
                onChange({
                  ...value,
                  lat: e.target.value ? Number(e.target.value) : null,
                })
              }
              placeholder="-6.2088"
              className="mt-1 min-h-9 w-full rounded-lg border border-border-subtle bg-surface px-2 font-mono text-xs text-text-primary"
            />
          </label>
          <label className="block">
            <span className="font-semibold text-text-secondary">Longitude</span>
            <input
              type="number"
              step="any"
              value={value.lng ?? ""}
              onChange={(e) =>
                onChange({
                  ...value,
                  lng: e.target.value ? Number(e.target.value) : null,
                })
              }
              placeholder="106.8456"
              className="mt-1 min-h-9 w-full rounded-lg border border-border-subtle bg-surface px-2 font-mono text-xs text-text-primary"
            />
          </label>
        </div>
      </div>

      {geoMessage ? (
        <p className="text-[11px] font-medium text-brand-maroon">{geoMessage}</p>
      ) : (
        <p className="text-[11px] text-text-secondary">
          Klik di peta atau seret pin marun untuk menentukan koordinat persis pintu masuk venue.
        </p>
      )}
    </div>
  );
}
