import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { events, orderItems, orders, seats, ticketTiers } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { AppShell } from "@/components/layout/AppShell";
import { CheckoutClient } from "@/components/checkout/CheckoutClient";

export const dynamic = "force-dynamic";

export default async function CheckoutOrderPage({
  params,
}: {
  params: Promise<{ orderId: string }>;
}) {
  const [{ orderId }, user] = await Promise.all([params, getCurrentUser()]);
  if (!user) redirect(`/auth?next=/checkout/${orderId}`);

  const [orderRow] = await db
    .select()
    .from(orders)
    .where(eq(orders.id, orderId))
    .limit(1);

  if (!orderRow) notFound();
  if (orderRow.userId !== user.id && user.globalRole !== "SUPER_ADMIN") {
    notFound();
  }

  const [[eventRow], items] = await Promise.all([
    db.select().from(events).where(eq(events.id, orderRow.eventId)).limit(1),
    db
      .select({
        id: orderItems.id,
        quantity: orderItems.quantity,
        unitPrice: orderItems.unitPrice,
        netUnitPrice: orderItems.netUnitPrice,
        tierName: ticketTiers.name,
        seatNumber: seats.seatNumber,
        zoneName: seats.zoneName,
      })
      .from(orderItems)
      .innerJoin(ticketTiers, eq(orderItems.tierId, ticketTiers.id))
      .leftJoin(seats, eq(orderItems.seatId, seats.id))
      .where(eq(orderItems.orderId, orderId)),
  ]);

  if (!eventRow) notFound();

  return (
    <AppShell
      user={{
        id: user.id,
        name: user.name,
        email: user.email,
        globalRole: user.globalRole,
        organizerName: user.organizer?.name ?? null,
      }}
    >
      <Suspense
        fallback={
          <div className="mx-auto max-w-2xl rounded-3xl border border-border-subtle bg-surface p-8 text-sm text-text-secondary">
            Memuat rincian pembayaran Midtrans...
          </div>
        }
      >
        <CheckoutClient
          order={{
            ...orderRow,
            expiresAt: orderRow.expiresAt.toISOString(),
          }}
          eventTitle={eventRow.title}
          eventSlug={eventRow.slug}
          items={items}
          midtransClientKey={process.env.NEXT_PUBLIC_MIDTRANS_CLIENT_KEY ?? null}
          midtransIsProduction={
            process.env.NEXT_PUBLIC_MIDTRANS_IS_PRODUCTION === "true" ||
            process.env.MIDTRANS_IS_PRODUCTION === "true"
          }
        />
      </Suspense>
    </AppShell>
  );
}
