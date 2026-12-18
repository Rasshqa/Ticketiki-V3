import { NextResponse, type NextRequest } from "next/server";

const ROOT_DOMAIN = (
  process.env.NEXT_PUBLIC_ROOT_DOMAIN || "localhost:3000"
).toLowerCase();

const RESERVED_SUBDOMAINS = new Set(["www", "app", "api", "admin"]);

function normalizeHost(rawHost: string): string {
  return rawHost.toLowerCase().trim();
}

export function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;

  // Skip Next internals, static assets, API routes, and direct /_sites rewrites
  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/api") ||
    pathname.startsWith("/sites") ||
    pathname.startsWith("/posters") ||
    pathname === "/favicon.ico" ||
    pathname === "/manifest.json"
  ) {
    return NextResponse.next();
  }

  const hostHeader = req.headers.get("host") || ROOT_DOMAIN;
  const host = normalizeHost(hostHeader);
  const hostNoPort = host.split(":")[0] || host;
  const rootNoPort = ROOT_DOMAIN.split(":")[0] || ROOT_DOMAIN;

  // Primary app hosts: localhost, 127.0.0.1, exact root domain, or vercel preview
  const isMainHost =
    host === ROOT_DOMAIN ||
    hostNoPort === rootNoPort ||
    hostNoPort === "localhost" ||
    hostNoPort === "127.0.0.1" ||
    hostNoPort.endsWith(".vercel.app");

  if (isMainHost) {
    return NextResponse.next();
  }

  // Handle subdomains like philharmonic.localhost:3000 or konser.ticketiki.com
  if (hostNoPort.endsWith(`.${rootNoPort}`)) {
    const sub = hostNoPort.slice(0, -(rootNoPort.length + 1));
    if (!sub || RESERVED_SUBDOMAINS.has(sub)) {
      return NextResponse.next();
    }
    const rewriteUrl = req.nextUrl.clone();
    rewriteUrl.pathname = `/sites/${encodeURIComponent(hostNoPort)}${pathname === "/" ? "" : pathname}`;
    rewriteUrl.search = search;
    return NextResponse.rewrite(rewriteUrl);
  }

  // Custom domains (e.g., senjasound.id)
  const rewriteUrl = req.nextUrl.clone();
  rewriteUrl.pathname = `/_sites/${encodeURIComponent(hostNoPort)}${pathname === "/" ? "" : pathname}`;
  rewriteUrl.search = search;
  return NextResponse.rewrite(rewriteUrl);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
