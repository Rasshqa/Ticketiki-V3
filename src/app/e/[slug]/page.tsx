import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { loadPublicEventBySlug } from "@/lib/event-loader";
import { AppShell } from "@/components/layout/AppShell";
import { EventPageRenderer } from "@/components/page-builder/EventPageRenderer";

export const dynamic = "force-dynamic";

export default async function EventSlugPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ claim?: string }>;
}) {
  const [{ slug }, query, user] = await Promise.all([
    params,
    searchParams,
    getCurrentUser(),
  ]);

  const data = await loadPublicEventBySlug(slug);
  if (!data) notFound();

  return (
    <AppShell
      user={
        user
          ? {
              id: user.id,
              name: user.name,
              email: user.email,
              globalRole: user.globalRole,
              organizerName: user.organizer?.name ?? null,
            }
          : null
      }
    >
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
    </AppShell>
  );
}
