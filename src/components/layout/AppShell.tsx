"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Compass,
  Music,
  Cpu,
  Bookmark,
  Ticket,
  LayoutDashboard,
  QrCode,
  ShieldCheck,
  Tag,
  LogOut,
  Menu,
  X,
  User as UserIcon,
} from "lucide-react";
import { TicketikiLogo } from "@/components/ui/BrandMark";

export interface ShellUser {
  id: string;
  name: string;
  email: string;
  globalRole: "SUPER_ADMIN" | "ORGANIZER" | "USER";
  organizerName?: string | null;
  hasStaffRole?: boolean;
}

interface AppShellProps {
  user: ShellUser | null;
  children: React.ReactNode;
}

export function AppShell({ user, children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setMobileOpen(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      router.push("/");
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  }

  const primaryNav = [
    { href: "/", label: "Explore Events", icon: Compass },
    { href: "/?category=Concerts", label: "Concerts & Music", icon: Music },
    { href: "/?category=Seminars", label: "Seminars & Tech", icon: Cpu },
    { href: "/?saved=true", label: "Saved Events", icon: Bookmark },
  ];

  const secondaryNav = [
    { href: "/my-tickets", label: "My Tickets", icon: Ticket },
    { href: "/organizer", label: "Organizer Studio", icon: LayoutDashboard },
    { href: "/scanner", label: "Web Scanner", icon: QrCode },
    { href: "/pricing", label: "SaaS Pricing", icon: Tag },
    ...(user?.globalRole === "SUPER_ADMIN"
      ? [{ href: "/admin", label: "Super Admin", icon: ShieldCheck }]
      : []),
  ];

  const renderSidebarContent = () => (
    <div className="flex h-full flex-col justify-between p-4">
      <div className="space-y-6">
        <div className="flex items-center justify-between px-2 pt-1">
          <Link href="/" onClick={() => setMobileOpen(false)}>
            <TicketikiLogo />
          </Link>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-text-secondary hover:bg-surface-alt lg:hidden"
            aria-label="Tutup menu navigasi"
          >
            <X className="h-5 w-5" strokeWidth={1.75} />
          </button>
        </div>

        <nav aria-label="Navigasi utama" className="space-y-1">
          {primaryNav.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={`flex min-h-11 items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                  active
                    ? "bg-brand-maroon text-surface"
                    : "text-text-primary hover:bg-surface-alt"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-border-subtle pt-4">
          <p className="px-3 pb-2 text-xs font-semibold text-text-secondary">
            Workspace & Operasional
          </p>
          <nav aria-label="Navigasi workspace" className="space-y-1">
            {secondaryNav.map((item) => {
              const Icon = item.icon;
              const active =
                item.href !== "/" && pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={`flex min-h-11 items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                    active
                      ? "bg-brand-maroon text-surface"
                      : "text-text-primary hover:bg-surface-alt"
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Maroon Pinstripe Promo Widget Card (UI/UX Design Brief) */}
        <div className="bg-maroon-pinstripe rounded-2xl p-4 text-surface">
          <p className="text-sm font-semibold leading-snug">
            Host Your Own Event with Custom Page & Seating
          </p>
          <p className="mt-1.5 text-xs leading-relaxed text-surface/85">
            Bangun halaman event, atur denah kursi 3 mode, dan kelola panitia
            gate dengan audit log real-time.
          </p>
          <Link
            href={user?.organizerName ? "/organizer" : "/auth?tab=register&role=organizer"}
            onClick={() => setMobileOpen(false)}
            className="mt-3 inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-accent-gold px-3 py-2 text-xs font-bold text-text-primary transition-colors hover:brightness-95"
          >
            {user?.organizerName ? "Buka Organizer Studio" : "Buat Event Pertama"}
          </Link>
        </div>
      </div>

      <div className="mt-6 space-y-3 border-t border-border-subtle pt-4">
        {user ? (
          <button
            type="button"
            disabled={signingOut}
            onClick={handleSignOut}
            className="flex min-h-11 w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-text-secondary transition-colors hover:bg-surface-alt hover:text-text-primary"
          >
            <LogOut className="h-4 w-4" strokeWidth={1.75} />
            <span>{signingOut ? "Keluar..." : "Log out"}</span>
          </button>
        ) : null}
        <div className="flex flex-wrap gap-x-3 gap-y-1 px-3 text-xs text-text-secondary">
          <Link href="/pricing" className="hover:text-brand-maroon">
            Pricing
          </Link>
          <Link href="/legal#terms" className="hover:text-brand-maroon">
            Terms
          </Link>
          <Link href="/legal#privacy" className="hover:text-brand-maroon">
            Privacy
          </Link>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-canvas text-text-primary">
      {/* Permanent Desktop Left Sidebar (240px, Soft Ivory #FAF8F5) */}
      <aside className="hidden w-[240px] shrink-0 border-r border-border-subtle bg-surface lg:block">
        <div className="sticky top-0 h-screen overflow-y-auto">
          {renderSidebarContent()}
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true" aria-label="Menu navigasi">
          <div
            className="fixed inset-0 bg-text-primary/40"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative z-10 h-full w-[272px] overflow-y-auto border-r border-border-subtle bg-surface">
            {renderSidebarContent()}
          </div>
        </div>
      ) : null}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Header (68px, Soft Ivory #FAF8F5) */}
        <header className="sticky top-0 z-30 flex h-[68px] items-center justify-between gap-3 border-b border-border-subtle bg-surface px-4 lg:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border-subtle bg-surface-alt px-3 text-sm font-medium text-text-primary lg:hidden"
              aria-label="Buka menu navigasi"
            >
              <Menu className="h-4 w-4" strokeWidth={1.75} />
              <span>Menu</span>
            </button>
            <div className="lg:hidden">
              <Link href="/">
                <TicketikiLogo size="sm" />
              </Link>
            </div>
          </div>

          <nav
            aria-label="Menu atas"
            className="hidden items-center gap-6 md:flex"
          >
            <Link
              href="/"
              className={`text-sm font-medium transition-colors ${
                pathname === "/"
                  ? "text-brand-maroon font-semibold"
                  : "text-text-secondary hover:text-text-primary"
              }`}
            >
              Discover
            </Link>
            <Link
              href="/my-tickets"
              className={`text-sm font-medium transition-colors ${
                pathname.startsWith("/my-tickets")
                  ? "text-brand-maroon font-semibold"
                  : "text-text-secondary hover:text-text-primary"
              }`}
            >
              My Tickets
            </Link>
            <Link
              href="/organizer"
              className={`text-sm font-medium transition-colors ${
                pathname.startsWith("/organizer")
                  ? "text-brand-maroon font-semibold"
                  : "text-text-secondary hover:text-text-primary"
              }`}
            >
              For Organizers
            </Link>
            <Link
              href="/pricing"
              className={`text-sm font-medium transition-colors ${
                pathname.startsWith("/pricing")
                  ? "text-brand-maroon font-semibold"
                  : "text-text-secondary hover:text-text-primary"
              }`}
            >
              Pricing
            </Link>
            <Link
              href="/scanner"
              className={`text-sm font-medium transition-colors ${
                pathname.startsWith("/scanner")
                  ? "text-brand-maroon font-semibold"
                  : "text-text-secondary hover:text-text-primary"
              }`}
            >
              Scanner
            </Link>
          </nav>

          <div className="flex items-center gap-2.5">
            <span className="hidden rounded-full border border-border-subtle bg-surface-alt px-3 py-1.5 font-mono text-xs font-semibold text-text-primary sm:inline-flex">
              IDR
            </span>
            {user ? (
              <Link
                href={
                  user.globalRole === "SUPER_ADMIN"
                    ? "/admin"
                    : user.organizerName
                      ? "/organizer"
                      : "/my-tickets"
                }
                className="inline-flex min-h-11 items-center gap-2 rounded-full bg-brand-maroon-dark px-4 py-2 text-xs font-semibold text-surface transition-colors hover:bg-brand-maroon"
              >
                <UserIcon className="h-3.5 w-3.5" strokeWidth={2} />
                <span className="max-w-[130px] truncate">{user.name}</span>
              </Link>
            ) : (
              <Link
                href="/auth"
                className="inline-flex min-h-11 items-center gap-2 rounded-full bg-brand-maroon-dark px-4 py-2 text-sm font-semibold text-surface transition-colors hover:bg-brand-maroon"
              >
                <UserIcon className="h-4 w-4" strokeWidth={2} />
                <span>Sign in</span>
              </Link>
            )}
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1280px] flex-1 px-4 py-6 lg:px-8 lg:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
