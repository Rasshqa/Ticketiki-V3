import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import {
  buildGoogleAuthUrl,
  generateOAuthState,
  generatePkcePair,
  getGoogleOAuthConfig,
  GOOGLE_OAUTH_COOKIE,
  sanitizeNextPath,
} from "@/lib/google-oauth";

export async function GET(request: Request) {
  const reqUrl = new URL(request.url);
  const config = getGoogleOAuthConfig(reqUrl.origin);

  if (!config) {
    const fallbackUrl = new URL("/auth?error=google_not_configured", reqUrl.origin);
    return NextResponse.redirect(fallbackUrl);
  }

  const state = generateOAuthState();
  const { codeVerifier, codeChallenge } = generatePkcePair();
  const nextPath = sanitizeNextPath(reqUrl.searchParams.get("next"));
  const registerAsOrganizer = reqUrl.searchParams.get("role") === "organizer";

  const cookieStore = await cookies();
  cookieStore.set(
    GOOGLE_OAUTH_COOKIE,
    JSON.stringify({
      state,
      codeVerifier,
      nextPath,
      registerAsOrganizer,
    }),
    {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 10, // 10 minutes
    }
  );

  const authUrl = buildGoogleAuthUrl({
    clientId: config.clientId,
    redirectUri: config.redirectUri,
    state,
    codeChallenge,
  });

  return NextResponse.redirect(authUrl);
}
