import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/http";

const coordSchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
});

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const { lat, lng } = coordSchema.parse({
      lat: url.searchParams.get("lat"),
      lng: url.searchParams.get("lng"),
    });

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3500);
      const res = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&addressdetails=1`,
        {
          headers: {
            "User-Agent": "TicketikiApp/1.0 (https://ticketiki.com)",
            Accept: "application/json",
          },
          signal: controller.signal,
        }
      );
      clearTimeout(timeout);

      if (res.ok) {
        const data = (await res.json()) as {
          display_name?: string;
          name?: string;
          address?: {
            city?: string;
            town?: string;
            municipality?: string;
            county?: string;
            state?: string;
          };
        };
        const rawCity =
          data.address?.city ||
          data.address?.town ||
          data.address?.municipality ||
          data.address?.county ||
          data.address?.state ||
          "";
        return NextResponse.json({
          lat,
          lng,
          venueName: data.name || "",
          address: data.display_name || `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
          city: rawCity.replace(/^Kota\s+/i, "").replace(/^Kabupaten\s+/i, ""),
        });
      }
    } catch {
      // Fallback gracefully
    }

    return NextResponse.json({
      lat,
      lng,
      venueName: "",
      address: `Koordinat ${lat.toFixed(5)}, ${lng.toFixed(5)}`,
      city: "",
    });
  } catch (err) {
    return handleApiError(err);
  }
}
