import Link from "next/link";
import { Check } from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
import { AppShell } from "@/components/layout/AppShell";
import { SUBSCRIPTION_PLANS } from "@/lib/rbac";
import { formatIdr } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function PricingPage() {
  const user = await getCurrentUser();
  const plans = Object.values(SUBSCRIPTION_PLANS);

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
              hasStaffRole: user.staffAssignments.length > 0,
            }
          : null
      }
    >
      <div className="space-y-8">
        <section className="bg-maroon-pinstripe rounded-3xl p-8 text-surface">
          <h1 className="text-3xl font-bold tracking-tight">
            Paket Langganan Organizer Ticketiki
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-surface/85 sm:text-base">
            Model Hybrid SaaS sesuai kebutuhan skala event Anda. Mulai gratis
            dengan subdomain otomatis, atau aktifkan custom domain, 2D Canvas
            Seating, dan WhatsApp Gateway di paket Pro.
          </p>
        </section>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          {plans.map((plan) => {
            const isPro = plan.tier === "PRO";
            const features = [
              `Komisi per tiket: ${plan.commissionRate}% + biaya payment gateway`,
              plan.allowCustomDomain
                ? "Custom Domain & SSL otomatis"
                : "Subdomain slug.ticketiki.com",
              plan.allowAdvancedSeating
                ? "Grid, 2D Canvas Bebas, dan Hybrid Seating"
                : "General Admission & Grid Matrix Seating",
              `Hingga ${plan.maxStaffPerEvent} akun Staf / Panitia per event`,
              plan.allowWhatsapp
                ? "E-Ticket via Email + WhatsApp Gateway"
                : "E-Ticket via Email",
            ];

            return (
              <div
                key={plan.tier}
                className={`flex flex-col justify-between rounded-2xl border p-6 ${
                  isPro
                    ? "border-brand-maroon bg-surface shadow-warm-md"
                    : "border-border-subtle bg-surface"
                }`}
              >
                <div>
                  <div className="flex items-center justify-between">
                    <h2 className="text-xl font-bold text-text-primary">
                      {plan.name}
                    </h2>
                    {isPro ? (
                      <span className="rounded-lg bg-accent-gold px-2.5 py-1 text-xs font-bold text-text-primary">
                        Pro Tier
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-3 font-mono text-2xl font-bold text-brand-maroon">
                    {plan.tier === "ENTERPRISE"
                      ? "Custom"
                      : plan.monthlyPriceIdr === 0
                        ? "Rp 0 / bln"
                        : `${formatIdr(plan.monthlyPriceIdr)} / bln`}
                  </p>
                  <ul className="mt-5 space-y-2.5 text-sm text-text-secondary">
                    {features.map((f) => (
                      <li key={f} className="flex items-start gap-2">
                        <Check className="mt-0.5 h-4 w-4 shrink-0 text-status-success" />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <Link
                  href={
                    user?.organizer
                      ? "/organizer/billing"
                      : "/auth?tab=register&role=organizer"
                  }
                  className={`mt-6 inline-flex min-h-11 w-full items-center justify-center rounded-xl px-4 py-2.5 text-sm font-semibold transition-colors ${
                    isPro
                      ? "bg-brand-maroon text-surface hover:bg-brand-maroon-dark"
                      : "border border-border-subtle bg-surface-alt text-text-primary hover:border-brand-maroon"
                  }`}
                >
                  {user?.organizer
                    ? `Kelola Paket ${plan.name}`
                    : `Mulai dengan ${plan.name}`}
                </Link>
              </div>
            );
          })}
        </div>
      </div>
    </AppShell>
  );
}
