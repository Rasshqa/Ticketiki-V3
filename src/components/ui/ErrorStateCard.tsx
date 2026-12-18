import Link from "next/link";
import { AlertTriangle, ArrowLeft, Compass, RefreshCw } from "lucide-react";
import { TicketikiLogo } from "./BrandMark";

interface ErrorStateCardProps {
  statusCode: string;
  codeLabel: string;
  title: string;
  description: string;
  hint?: string;
  digest?: string;
  primaryHref?: string;
  primaryLabel?: string;
  secondaryHref?: string;
  secondaryLabel?: string;
  onRetry?: () => void;
}

export function ErrorStateCard({
  statusCode,
  codeLabel,
  title,
  description,
  hint,
  digest,
  primaryHref = "/",
  primaryLabel = "Kembali ke Explore Events",
  secondaryHref,
  secondaryLabel,
  onRetry,
}: ErrorStateCardProps) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-canvas px-4 py-12 text-text-primary">
      <div className="mb-6">
        <Link href="/">
          <TicketikiLogo />
        </Link>
      </div>

      <section
        role="alert"
        aria-live="assertive"
        className="w-full max-w-xl overflow-hidden rounded-3xl border border-border-subtle bg-surface shadow-warm-md"
      >
        <div className="bg-maroon-pinstripe px-6 py-6 text-surface sm:px-8">
          <div className="flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2 rounded-full bg-brand-maroon-dark px-3.5 py-1 font-mono text-xs font-bold text-accent-gold">
              <AlertTriangle className="h-3.5 w-3.5" />
              {codeLabel}
            </span>
            <span className="font-mono text-3xl font-bold tracking-tight text-surface/90">
              {statusCode}
            </span>
          </div>
          <h1 className="mt-4 text-2xl font-bold leading-snug text-surface">
            {title}
          </h1>
        </div>

        <div className="space-y-5 p-6 sm:p-8">
          <p className="text-sm leading-relaxed text-text-secondary sm:text-base">
            {description}
          </p>

          {hint ? (
            <div className="rounded-2xl border border-border-subtle bg-surface-alt px-4 py-3 text-xs leading-relaxed text-text-primary">
              <strong className="font-semibold text-brand-maroon">
                Saran Tindakan:{" "}
              </strong>
              {hint}
            </div>
          ) : null}

          {digest ? (
            <p className="font-mono text-xs text-text-secondary">
              Referensi insiden: <span className="text-text-primary">{digest}</span>
            </p>
          ) : null}

          <div className="flex flex-wrap items-center gap-3 pt-2">
            {onRetry ? (
              <button
                type="button"
                onClick={onRetry}
                className="inline-flex min-h-11 items-center gap-2 rounded-full bg-accent-gold px-6 py-2.5 text-sm font-bold text-text-primary transition-colors hover:brightness-95"
              >
                <RefreshCw className="h-4 w-4" />
                <span>Coba Muat Ulang</span>
              </button>
            ) : null}

            <Link
              href={primaryHref}
              className="inline-flex min-h-11 items-center gap-2 rounded-full bg-brand-maroon px-6 py-2.5 text-sm font-semibold text-surface transition-colors hover:bg-brand-maroon-dark"
            >
              <Compass className="h-4 w-4" />
              <span>{primaryLabel}</span>
            </Link>

            {secondaryHref && secondaryLabel ? (
              <Link
                href={secondaryHref}
                className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border-subtle bg-surface-alt px-5 py-2.5 text-sm font-semibold text-text-primary hover:border-brand-maroon"
              >
                <ArrowLeft className="h-4 w-4" />
                <span>{secondaryLabel}</span>
              </Link>
            ) : null}
          </div>
        </div>
      </section>
    </div>
  );
}
