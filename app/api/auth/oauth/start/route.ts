import { NextResponse, connection, type NextRequest } from "next/server";
import { buildAuthorizationUrl, createOAuthState, isOAuthConfigured } from "@/lib/oauth";

export async function GET(req: NextRequest) {
  await connection();
  const returnTo = req.nextUrl.searchParams.get("returnTo") || "/";

  if (!isOAuthConfigured()) {
    const loginUrl = new URL("/login", req.nextUrl.origin);
    loginUrl.searchParams.set("oauth", "not_configured");
    return NextResponse.redirect(loginUrl);
  }

  const state = createOAuthState(returnTo);
  const authUrl = buildAuthorizationUrl(state);
  return NextResponse.redirect(authUrl);
}