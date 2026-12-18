import Link from "next/link";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { loadPublicEventByDomain } from "@/lib/event-loader";
import { EventPageRenderer } from "@/components/page-builder/EventPageRenderer";
import { TicketikiLogo } from "@/components/ui/BrandMark";

export const dynamic = "force-dynamic";

export default async function TenantDomainPage({
  params,
  searchParams,
}: {
  params: Promise<{ domain: string }>;
  searchParams: Promise<{ claim?: string }>;
}) {
  const [{ domain }, query, user] = await Promise.all([
    params,
    searchParams,
    getCurrentUser(),
  ]);

  const decodedDomain = decodeURIComponent(domain);
  const data = await loadPublicEventByDomain(decodedDomain);
  if (!data) notFound();

  return (
    <div className="min-h-screen bg-canvas text-text-primary">
      <header className="border-b border-border-subtle bg-surface px-4 py-3.5 sm:px-8">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="font-bold text-brand-maroon">
              {data.organizer.name}
            </span>
            <span className="rounded-lg bg-surface-alt px-2 py-0.5 font-mono text-[11px] text-text-secondary">
              {decodedDomain}
            </span>
          </div>
          <Link
            href={process.env.NEXT_PUBLIC_APP_URL || "/"}
            className="inline-flex items-center gap-2 text-xs text-text-secondary hover:text-brand-maroon"
          >
            <span>Powered by</span>
            <TicketikiLogo size="sm" />
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-8">
        <EventPageRenderer
          event={data.event}
          organizer={data.organizer}
          blocks={data.page?.blocksJson ?? []}
          themeConfig={data.page?.themeConfigJson ?? {}}
          tiers={data.tiers}
          seats={data.seats}
          layout={data.layout}
          user={
            user
              ? {
                  id: user.id,
                  name: user.name,
                  email: user.email,
                  phone: user.phone,
                }
              : null
          }
          claimToken={query.claim}
        />
      </main>
    </div>
  );
}
