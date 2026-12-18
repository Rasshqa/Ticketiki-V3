import { NextResponse } from "next/server";
import { checkRateLimit } from "@/lib/rate-limit";
import { AppError, handleApiError } from "@/lib/http";

export interface MapSearchResult {
  displayName: string;
  venueName: string;
  city: string;
  lat: number;
  lng: number;
}

const INDONESIA_PRESETS: MapSearchResult[] = [
  {
    venueName: "Aula Simfonia Jakarta",
    displayName: "Aula Simfonia Jakarta, Kemayoran, Jakarta Pusat, DKI Jakarta",
    city: "Jakarta",
    lat: -6.1536,
    lng: 106.8547,
  },
  {
    venueName: "Gelora Bung Karno (GBK) Senayan",
    displayName: "Stadion Utama Gelora Bung Karno, Tanah Abang, Jakarta Pusat",
    city: "Jakarta",
    lat: -6.2186,
    lng: 106.8025,
  },
  {
    venueName: "Jakarta Convention Center (JCC)",
    displayName: "Jakarta Convention Center, Gelora, Tanah Abang, Jakarta Pusat",
    city: "Jakarta",
    lat: -6.2146,
    lng: 106.8074,
  },
  {
    venueName: "ICE BSD City",
    displayName: "Indonesia Convention Exhibition (ICE) BSD City, Tangerang, Banten",
    city: "Tangerang",
    lat: -6.3006,
    lng: 106.6365,
  },
  {
    venueName: "Eldorado Dome & Park",
    displayName: "Eldorado Dome, Jl. Dr. Setiabudi No. 438, Bandung, Jawa Barat",
    city: "Bandung",
    lat: -6.8467,
    lng: 107.5944,
  },
  {
    venueName: "Sabuga ITB Bandung",
    displayName: "Sasana Budaya Ganesha (Sabuga), Coblong, Bandung, Jawa Barat",
    city: "Bandung",
    lat: -6.8856,
    lng: 107.6083,
  },
  {
    venueName: "Jogja Expo Center (JEC)",
    displayName: "Jogja Expo Center, Banguntapan, Bantul, DI Yogyakarta",
    city: "Yogyakarta",
    lat: -7.7986,
    lng: 110.4023,
  },
  {
    venueName: "Grand City Convention Hall",
    displayName: "Grand City Mall & Convex, Gubeng, Surabaya, Jawa Timur",
    city: "Surabaya",
    lat: -7.2618,
    lng: 112.751,
  },
  {
    venueName: "Bali Nusa Dua Convention Center",
    displayName: "BNDCC, Nusa Dua, Badung, Bali",
    city: "Denpasar",
    lat: -8.7952,
    lng: 115.2256,
  },
];

export async function GET(request: Request) {
  try {
    const ip =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
    const rl = checkRateLimit(`maps-search:${ip}`, 60, 60_000);
    if (!rl.allowed) {
      throw new AppError(
        "Terlalu banyak permintaan pencarian lokasi. Tunggu sebentar.",
        429,
        "RATE_LIMITED"
      );
    }

    const url = new URL(request.url);
    const q = url.searchParams.get("q")?.trim() || "";
    if (q.length < 2) {
      return NextResponse.json({ results: INDONESIA_PRESETS.slice(0, 5) });
    }

    const lower = q.toLowerCase();
    const localMatches = INDONESIA_PRESETS.filter(
      (p) =>
        p.venueName.toLowerCase().includes(lower) ||
        p.displayName.toLowerCase().includes(lower) ||
        p.city.toLowerCase().includes(lower)
    );

    // Live OpenStreetMap Nominatim Geocoding (3.5s timeout so UI stays snappy)
    let nominatimResults: MapSearchResult[] = [];
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3500);
      const nomRes = await fetch(
        `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=5&countrycodes=id&q=${encodeURIComponent(
          q
        )}`,
        {
          headers: {
            "User-Agent": "TicketikiApp/1.0 (https://ticketiki.com)",
            Accept: "application/json",
          },
          signal: controller.signal,
        }
      );
      clearTimeout(timeout);

      if (nomRes.ok) {
        const raw = (await nomRes.json()) as Array<{
          display_name: string;
          name?: string;
          lat: string;
          lon: string;
          address?: {
            city?: string;
            town?: string;
            county?: string;
            municipality?: string;
            state?: string;
          };
        }>;
        nominatimResults = raw.map((item) => {
          const city =
            item.address?.city ||
            item.address?.town ||
            item.address?.municipality ||
            item.address?.county ||
            item.address?.state ||
            "Indonesia";
          return {
            venueName:
              item.name || item.display_name.split(",")[0]?.trim() || q,
            displayName: item.display_name,
            city: city.replace(/^Kota\s+/i, "").replace(/^Kabupaten\s+/i, ""),
            lat: Number(item.lat),
            lng: Number(item.lon),
          };
        });
      }
    } catch {
      // Fall back smoothly to local presets if external geocoder times out or is unreachable
    }

    // Merge deduplicated results (local venue presets + live Nominatim hits)
    const combined: MapSearchResult[] = [...localMatches];
    for (const item of nominatimResults) {
      const duplicate = combined.some(
        (existing) =>
          Math.abs(existing.lat - item.lat) < 0.002 &&
          Math.abs(existing.lng - item.lng) < 0.002
      );
      if (!duplicate) combined.push(item);
    }

    return NextResponse.json({ results: combined.slice(0, 7) });
  } catch (err) {
    return handleApiError(err);
  }
}
