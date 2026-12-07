import { NextResponse, connection, type NextRequest } from "next/server";
import { getDb } from "@/lib/db";
import { startSession } from "@/lib/auth";
import { exchangeCodeForUserInfo, findOrCreateSsoUser, verifyOAuthState } from "@/lib/oauth";

export async function GET(req: NextRequest) {
  await connection();
  const code = req.nextUrl.searchParams.get("code");
  const state = req.nextUrl.searchParams.get("state") || "";
  const errorParam = req.nextUrl.searchParams.get("error");

  if (errorParam || !code || !state) {
    return NextResponse.redirect(new URL("/login?oauth=error", req.nextUrl.origin));
  }

  const verifiedState = verifyOAuthState(state);
  if (!verifiedState) {
    return NextResponse.redirect(new URL("/login?oauth=invalid_state", req.nextUrl.origin));
  }

  const profile = await exchangeCodeForUserInfo(code);
  if (!profile) {
    return NextResponse.redirect(new URL("/login?oauth=failed", req.nextUrl.origin));
  }

  const userId = await findOrCreateSsoUser(await getDb(), profile);
  await startSession(userId);
  return NextResponse.redirect(new URL(verifiedState.returnTo, req.nextUrl.origin));
}