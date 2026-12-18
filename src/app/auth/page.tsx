"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { TicketikiLogo } from "@/components/ui/BrandMark";

const DEMO_ACCOUNTS = [
  { label: "Attendee", email: "attendee@ticketiki.com", pass: "Attendee123!" },
  {
    label: "Organizer A (Pro)",
    email: "organizer-a@ticketiki.com",
    pass: "Organizer123!",
  },
  {
    label: "Organizer B (Starter)",
    email: "organizer-b@ticketiki.com",
    pass: "Organizer123!",
  },
  {
    label: "Gate Scanner",
    email: "scanner@ticketiki.com",
    pass: "Staff123!",
  },
  { label: "Ops Manager", email: "ops@ticketiki.com", pass: "Staff123!" },
  { label: "Super Admin", email: "admin@ticketiki.com", pass: "Admin123!" },
];

const OAUTH_ERROR_MESSAGES: Record<string, string> = {
  google_not_configured:
    "Google OAuth belum dikonfigurasi. Isi GOOGLE_CLIENT_ID dan GOOGLE_CLIENT_SECRET di .env.local (Authorized Redirect URI: http://localhost:3000/api/auth/google/callback).",
  google_cancelled: "Proses masuk dengan Google dibatalkan.",
  google_state_invalid:
    "Sesi verifikasi Google OAuth tidak valid atau kadaluarsa. Silakan coba lagi.",
  google_email_unverified:
    "Email pada akun Google Anda belum terverifikasi. Gunakan akun Google dengan email terverifikasi.",
  google_failed:
    "Gagal menyelesaikan autentikasi Google. Periksa kredensial OAuth lalu coba lagi.",
};

function AuthFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialTab =
    searchParams.get("tab") === "register" ? "register" : "login";
  const initialOrg = searchParams.get("role") === "organizer";
  const oauthErrorParam = searchParams.get("error");

  const [tab, setTab] = useState<"login" | "register">(initialTab);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [registerAsOrganizer, setRegisterAsOrganizer] = useState(initialOrg);
  const [organizerName, setOrganizerName] = useState("");
  const [error, setError] = useState<string | null>(
    oauthErrorParam ? (OAUTH_ERROR_MESSAGES[oauthErrorParam] ?? null) : null
  );
  const [submitting, setSubmitting] = useState(false);

  const googleAuthHref = (() => {
    const params = new URLSearchParams();
    const next = searchParams.get("next");
    if (next && next.startsWith("/")) params.set("next", next);
    if (tab === "register" && registerAsOrganizer) {
      params.set("role", "organizer");
    }
    const qs = params.toString();
    return qs ? `/api/auth/google?${qs}` : "/api/auth/google";
  })();

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const endpoint =
        tab === "login" ? "/api/auth/login" : "/api/auth/register";
      const payload =
        tab === "login"
          ? { email, password }
          : {
              name,
              email,
              phone,
              password,
              registerAsOrganizer,
              organizerName: registerAsOrganizer ? organizerName : undefined,
            };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Autentikasi gagal.");
        return;
      }

      const role = data.user?.globalRole;
      const next = searchParams.get("next");
      if (next && next.startsWith("/")) {
        router.push(next);
      } else if (role === "SUPER_ADMIN") {
        router.push("/admin");
      } else if (role === "ORGANIZER") {
        router.push("/organizer");
      } else if (email === "scanner@ticketiki.com") {
        router.push("/scanner");
      } else {
        router.push("/my-tickets");
      }
      router.refresh();
    } catch {
      setError("Koneksi ke server terputus. Coba lagi.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-canvas px-4 py-10">
      <div className="mb-6">
        <Link href="/">
          <TicketikiLogo />
        </Link>
      </div>

      <div className="w-full max-w-md overflow-hidden rounded-3xl border border-border-subtle bg-surface shadow-warm-md">
        <div className="bg-maroon-pinstripe px-6 py-5 text-surface">
          <h1 className="text-xl font-bold">
            {tab === "login"
              ? "Masuk ke Ticketiki"
              : "Buat Akun Baru"}
          </h1>
          <p className="mt-1 text-xs text-surface/85">
            {tab === "login"
              ? "Lanjutkan ke tiket dan event Anda."
              : "Mulai pesan tiket atau buat event pertama Anda."}
          </p>
        </div>

        <div className="p-6">
          <div className="mb-5 grid grid-cols-2 gap-2 rounded-xl bg-surface-alt p-1">
            <button
              type="button"
              onClick={() => {
                setTab("login");
                setError(null);
              }}
              className={`min-h-10 rounded-lg text-sm font-semibold transition-colors ${
                tab === "login"
                  ? "bg-brand-maroon text-surface"
                  : "text-text-secondary hover:text-text-primary"
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setTab("register");
                setError(null);
              }}
              className={`min-h-10 rounded-lg text-sm font-semibold transition-colors ${
                tab === "register"
                  ? "bg-brand-maroon text-surface"
                  : "text-text-secondary hover:text-text-primary"
              }`}
            >
              Daftar
            </button>
          </div>

          {error ? (
            <div
              role="alert"
              className="mb-4 rounded-xl border border-status-error/30 bg-status-error/10 px-4 py-3 text-sm text-status-error"
            >
              {error}
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="space-y-4">
            {tab === "register" ? (
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-text-secondary">
                  Nama Lengkap
                </span>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Nama Anda"
                  className="min-h-11 w-full rounded-xl border border-border-subtle bg-surface-alt px-3.5 text-sm text-text-primary"
                />
              </label>
            ) : null}

            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-text-secondary">
                Email
              </span>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nama@domain.com"
                className="min-h-11 w-full rounded-xl border border-border-subtle bg-surface-alt px-3.5 text-sm text-text-primary"
              />
            </label>

            {tab === "register" ? (
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-text-secondary">
                  Nomor WhatsApp (Opsional)
                </span>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+62812..."
                  className="min-h-11 w-full rounded-xl border border-border-subtle bg-surface-alt px-3.5 text-sm text-text-primary"
                />
              </label>
            ) : null}

            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-text-secondary">
                Password
              </span>
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimal 8 karakter"
                className="min-h-11 w-full rounded-xl border border-border-subtle bg-surface-alt px-3.5 text-sm text-text-primary"
              />
            </label>

            {tab === "register" ? (
              <div className="space-y-3 rounded-xl border border-border-subtle bg-surface-alt p-3.5">
                <label className="flex cursor-pointer items-center gap-2.5 text-sm font-medium text-text-primary">
                  <input
                    type="checkbox"
                    checked={registerAsOrganizer}
                    onChange={(e) => setRegisterAsOrganizer(e.target.checked)}
                    className="h-4 w-4 accent-brand-maroon"
                  />
                  <span>Daftar sebagai Event Organizer</span>
                </label>
                {registerAsOrganizer ? (
                  <input
                    type="text"
                    required
                    value={organizerName}
                    onChange={(e) => setOrganizerName(e.target.value)}
                    placeholder="Nama Organisasi / Promotor"
                    className="min-h-11 w-full rounded-xl border border-border-subtle bg-surface px-3.5 text-sm text-text-primary"
                  />
                ) : null}
              </div>
            ) : null}

            <button
              type="submit"
              disabled={submitting}
              className="min-h-11 w-full rounded-xl bg-brand-maroon px-4 py-2.5 text-sm font-semibold text-surface transition-colors hover:bg-brand-maroon-dark disabled:opacity-60"
            >
              {submitting
                ? "Memproses..."
                : tab === "login"
                  ? "Masuk"
                  : "Buat Akun"}
            </button>
          </form>

          <div className="my-5 flex items-center gap-3">
            <span className="h-px flex-1 bg-border-subtle" />
            <span className="text-xs font-medium text-text-secondary">atau</span>
            <span className="h-px flex-1 bg-border-subtle" />
          </div>

          <a
            href={googleAuthHref}
            className="flex min-h-11 w-full items-center justify-center gap-3 rounded-xl border border-border-subtle bg-surface-alt px-4 py-2.5 text-sm font-semibold text-text-primary transition-colors hover:border-brand-maroon hover:bg-canvas"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.56-5.15 3.56-8.65z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.45 1.14-4.06 1.14-3.12 0-5.77-2.11-6.72-4.95H1.28v3.1A12 12 0 0 0 12 24z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.28A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.38-2.28v-3.1H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.38l4-3.1z"
              />
              <path
                fill="#EA4335"
                d="M12 4.77c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.62l4 3.1c.95-2.84 3.6-4.95 6.72-4.95z"
              />
            </svg>
            <span>
              {tab === "register" && registerAsOrganizer
                ? "Daftar Organizer dengan Google"
                : "Lanjutkan dengan Google"}
            </span>
          </a>

          {tab === "login" ? (
            <div className="mt-6 border-t border-border-subtle pt-4">
              <p className="mb-2 text-xs font-semibold text-text-secondary">
                Isi Cepat Akun Demo (Seed Lokal)
              </p>
              <div className="flex flex-wrap gap-1.5">
                {DEMO_ACCOUNTS.map((acc) => (
                  <button
                    key={acc.email}
                    type="button"
                    onClick={() => {
                      setEmail(acc.email);
                      setPassword(acc.pass);
                    }}
                    className="rounded-lg border border-border-subtle bg-surface-alt px-2.5 py-1.5 text-xs font-medium text-text-primary hover:border-brand-maroon"
                  >
                    {acc.label}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export default function AuthPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-canvas text-sm text-text-secondary">
          Memuat halaman autentikasi...
        </div>
      }
    >
      <AuthFormContent />
    </Suspense>
  );
}
