import { MapPin, Calendar, Clock, ShieldCheck } from "lucide-react";
import type {
  PageBlock,
  PageThemeConfig,
  RefundPolicy,
  VenueCanvasElement,
} from "@/db/schema";
import { formatEventScheduleRange } from "@/lib/format";
import { sanitizeCustomCss, sanitizeCustomHtml } from "@/lib/sanitize";
import {
  SeatingViewer,
  type PublicSeat,
  type PublicTier,
} from "@/components/seating/SeatingViewer";
import { EventLocationMap } from "@/components/maps/EventLocationMap";
import { CountdownBlock } from "./CountdownBlock";

interface EventPageRendererProps {
  event: {
    id: string;
    title: string;
    slug: string;
    category: string | null;
    description: string | null;
    venueName: string | null;
    venueAddress?: string | null;
    venueLat?: number | null;
    venueLng?: number | null;
    city: string | null;
    eventType: string;
    startAt: string;
    endAt: string;
    seatingMode: "NONE" | "GRID" | "CANVAS" | "HYBRID";
    seatLockMinutes: number;
    refundPolicyJson: RefundPolicy;
  };
  organizer: {
    name: string;
    commissionRate: string;
  };
  blocks: PageBlock[];
  themeConfig: PageThemeConfig;
  tiers: PublicTier[];
  seats: PublicSeat[];
  layout: {
    canvasWidth: number;
    canvasHeight: number;
    elementsJson: VenueCanvasElement[];
  } | null;
  user: { id: string; name: string; email: string; phone: string | null } | null;
  claimToken?: string;
}

export function EventPageRenderer({
  event,
  organizer,
  blocks,
  themeConfig,
  tiers,
  seats,
  layout,
  user,
  claimToken,
}: EventPageRendererProps) {
  const effectiveBlocks: PageBlock[] =
    blocks.length > 0
      ? blocks
      : [
          {
            id: "default-hero",
            type: "hero",
            data: {
              headline: event.title,
              subheadline: event.description || "",
              ctaLabel: "Pilih Tiket",
            },
          },
          {
            id: "default-seating",
            type: "seating_embed",
            data: { title: "Pemesanan Tiket & Kursi" },
          },
        ];

  const hasBookingBlock = effectiveBlocks.some(
    (b) => b.type === "seating_embed" || b.type === "pricing"
  );
  const hasLocationBlock = effectiveBlocks.some((b) => b.type === "location");

  const seatingNode = (
    <SeatingViewer
      eventId={event.id}
      eventSlug={event.slug}
      seatingMode={event.seatingMode}
      seatLockMinutes={event.seatLockMinutes}
      commissionRate={Number(organizer.commissionRate || "5")}
      canvasWidth={layout?.canvasWidth ?? 1000}
      canvasHeight={layout?.canvasHeight ?? 560}
      elements={layout?.elementsJson ?? []}
      initialTiers={tiers}
      initialSeats={seats}
      user={user}
      claimToken={claimToken}
    />
  );

  let renderedBooking = false;

  return (
    <div className="space-y-8">
      {effectiveBlocks.map((block) => {
        const d = block.data;

        if (block.type === "hero") {
          const headline =
            typeof d.headline === "string" && d.headline
              ? d.headline
              : event.title;
          const subheadline =
            typeof d.subheadline === "string"
              ? d.subheadline
              : event.description || "";
          const ctaLabel =
            typeof d.ctaLabel === "string" && d.ctaLabel
              ? d.ctaLabel
              : "Pilih Tiket Sekarang";

          return (
            <section
              key={block.id}
              className={`${
                themeConfig.showPinstripe === false
                  ? "bg-brand-maroon"
                  : "bg-maroon-pinstripe"
              } rounded-3xl p-6 text-surface shadow-warm-md sm:p-10`}
              style={
                themeConfig.primaryColor
                  ? { backgroundColor: themeConfig.primaryColor }
                  : undefined
              }
            >
              <p className="text-xs font-semibold uppercase tracking-wider text-accent-gold">
                {organizer.name} · {event.category || "Event"} · {event.eventType}
              </p>
              <h1 className="mt-2 max-w-3xl text-3xl font-bold leading-tight tracking-[-0.02em] sm:text-4xl">
                {headline}
              </h1>
              {subheadline ? (
                <p className="mt-3 max-w-2xl text-sm leading-relaxed text-surface/85 sm:text-base">
                  {subheadline}
                </p>
              ) : null}

              <div className="mt-6 flex flex-wrap items-center gap-4 text-sm text-surface/90">
                <span className="inline-flex items-center gap-1.5">
                  <Calendar className="h-4 w-4 text-accent-gold" />
                  {formatEventScheduleRange(event.startAt, event.endAt)}
                </span>
                {event.venueName ? (
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="h-4 w-4 text-accent-gold" />
                    {event.venueName}, {event.city}
                  </span>
                ) : null}
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-accent-gold" />
                  {event.refundPolicyJson?.allowed
                    ? `Refund tersedia (maks. ${event.refundPolicyJson.deadlineHoursBeforeEvent ?? 24} jam sebelum acara)`
                    : "Tiket non-refundable"}
                </span>
              </div>

              <div className="mt-6">
                <a
                  href="#ticket-selection"
                  className="inline-flex min-h-11 items-center rounded-full bg-accent-gold px-6 py-2.5 text-sm font-bold text-text-primary transition-colors hover:brightness-95"
                >
                  {ctaLabel}
                </a>
              </div>
            </section>
          );
        }

        if (block.type === "countdown") {
          return (
            <CountdownBlock
              key={block.id}
              targetIso={event.startAt}
              label={
                typeof d.label === "string"
                  ? d.label
                  : "Hitung Mundur Menuju Acara"
              }
            />
          );
        }

        if (block.type === "lineup") {
          const items = Array.isArray(d.items)
            ? (d.items as Array<{ name?: string; role?: string }>)
            : [];
          if (items.length === 0) return null;
          return (
            <section
              key={block.id}
              className="rounded-3xl border border-border-subtle bg-surface p-6"
            >
              <h2 className="text-xl font-bold text-text-primary">
                {typeof d.title === "string" ? d.title : "Lineup & Pembicara"}
              </h2>
              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {items.map((item, idx) => (
                  <div
                    key={idx}
                    className="flex items-center gap-3.5 rounded-2xl border border-border-subtle bg-surface-alt p-4"
                  >
                    <span className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-brand-maroon font-mono text-sm font-bold text-surface">
                      {(item.name || "SP").slice(0, 2).toUpperCase()}
                    </span>
                    <div>
                      <p className="font-semibold text-text-primary">
                        {item.name}
                      </p>
                      <p className="text-xs text-text-secondary">{item.role}</p>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          );
        }

        if (block.type === "rundown") {
          const items = Array.isArray(d.items)
            ? (d.items as Array<{ time?: string; title?: string; detail?: string }>)
            : [];
          if (items.length === 0) return null;
          return (
            <section
              key={block.id}
              className="rounded-3xl border border-border-subtle bg-surface p-6"
            >
              <h2 className="text-xl font-bold text-text-primary">
                {typeof d.title === "string" ? d.title : "Susunan Acara"}
              </h2>
              <ol className="mt-4 space-y-3">
                {items.map((item, idx) => (
                  <li
                    key={idx}
                    className="flex flex-col gap-1 rounded-2xl border border-border-subtle bg-surface-alt p-4 sm:flex-row sm:items-center sm:gap-5"
                  >
                    <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-brand-maroon sm:min-w-[110px]">
                      <Clock className="h-3.5 w-3.5" />
                      {item.time}
                    </span>
                    <div>
                      <p className="font-semibold text-text-primary">
                        {item.title}
                      </p>
                      {item.detail ? (
                        <p className="text-xs text-text-secondary">
                          {item.detail}
                        </p>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ol>
            </section>
          );
        }

        if (block.type === "seating_embed" || block.type === "pricing") {
          if (renderedBooking) return null;
          renderedBooking = true;
          return (
            <section key={block.id} className="space-y-4">
              <h2 className="text-xl font-bold text-text-primary">
                {typeof d.title === "string"
                  ? d.title
                  : "Pilih Kursi & Tiket"}
              </h2>
              {seatingNode}
            </section>
          );
        }

        if (block.type === "faq") {
          const items = Array.isArray(d.items)
            ? (d.items as Array<{ question?: string; answer?: string }>)
            : [];
          if (items.length === 0) return null;
          return (
            <section
              key={block.id}
              className="rounded-3xl border border-border-subtle bg-surface p-6"
            >
              <h2 className="text-xl font-bold text-text-primary">
                {typeof d.title === "string" ? d.title : "Pertanyaan Umum"}
              </h2>
              <div className="mt-4 space-y-2.5">
                {items.map((item, idx) => (
                  <details
                    key={idx}
                    className="rounded-2xl border border-border-subtle bg-surface-alt p-4"
                  >
                    <summary className="cursor-pointer font-semibold text-text-primary">
                      {item.question}
                    </summary>
                    <p className="mt-2 text-sm leading-relaxed text-text-secondary">
                      {item.answer}
                    </p>
                  </details>
                ))}
              </div>
            </section>
          );
        }

        if (block.type === "sponsors") {
          const items = Array.isArray(d.items)
            ? (d.items as Array<{ name?: string; tier?: string }>)
            : [];
          if (items.length === 0) return null;
          return (
            <section
              key={block.id}
              className="rounded-3xl border border-border-subtle bg-surface p-6"
            >
              <h2 className="text-xl font-bold text-text-primary">
                {typeof d.title === "string" ? d.title : "Sponsor & Mitra"}
              </h2>
              <div className="mt-4 flex flex-wrap gap-3">
                {items.map((s, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl border border-border-subtle bg-surface-alt px-4 py-2.5 text-sm font-semibold text-text-primary"
                  >
                    {s.name}
                    {s.tier ? (
                      <span className="ml-2 text-xs font-normal text-text-secondary">
                        ({s.tier})
                      </span>
                    ) : null}
                  </div>
                ))}
              </div>
            </section>
          );
        }

        if (block.type === "location") {
          const venueLabel =
            typeof d.venue === "string" && d.venue
              ? d.venue
              : event.venueName || "Venue Event";
          const addressLabel =
            event.venueAddress ||
            (typeof d.address === "string" && d.address
              ? d.address
              : event.city || "");

          return (
            <section
              key={block.id}
              className="space-y-4 rounded-3xl border border-border-subtle bg-surface p-6"
            >
              <h2 className="text-xl font-bold text-text-primary">
                Lokasi Venue & Peta
              </h2>
              {event.venueLat !== null &&
              event.venueLat !== undefined &&
              event.venueLng !== null &&
              event.venueLng !== undefined ? (
                <EventLocationMap
                  venueName={venueLabel}
                  address={addressLabel}
                  city={event.city}
                  lat={event.venueLat}
                  lng={event.venueLng}
                />
              ) : (
                <div>
                  <p className="flex items-center gap-2 text-base font-semibold text-brand-maroon">
                    <MapPin className="h-4 w-4" />
                    {venueLabel}
                  </p>
                  <p className="mt-1 text-sm text-text-secondary">
                    {addressLabel}
                  </p>
                </div>
              )}
            </section>
          );
        }

        if (block.type === "custom_html") {
          const scopeClass =
            typeof d.scopeClass === "string"
              ? d.scopeClass
              : `custom-block-${block.id.replace(/[^a-zA-Z0-9_-]/g, "")}`;
          const safeHtml = sanitizeCustomHtml(
            typeof d.html === "string" ? d.html : ""
          );
          const safeCss = sanitizeCustomCss(
            typeof d.css === "string" ? d.css : "",
            scopeClass
          );

          return (
            <section
              key={block.id}
              className={`rounded-3xl border border-border-subtle bg-surface p-6 ${scopeClass}`}
            >
              {safeCss ? <style>{safeCss}</style> : null}
              <div
                className="prose max-w-none text-sm text-text-primary"
                dangerouslySetInnerHTML={{ __html: safeHtml }}
              />
            </section>
          );
        }

        return null;
      })}

      {!hasBookingBlock ? seatingNode : null}

      {!hasLocationBlock &&
      event.venueLat !== null &&
      event.venueLat !== undefined &&
      event.venueLng !== null &&
      event.venueLng !== undefined ? (
        <section className="space-y-4 rounded-3xl border border-border-subtle bg-surface p-6">
          <h2 className="text-xl font-bold text-text-primary">
            Lokasi Venue & Peta
          </h2>
          <EventLocationMap
            venueName={event.venueName || "Venue Event"}
            address={event.venueAddress || event.city || ""}
            city={event.city}
            lat={event.venueLat}
            lng={event.venueLng}
          />
        </section>
      ) : null}
    </div>
  );
}
