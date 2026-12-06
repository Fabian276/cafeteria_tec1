import { NextResponse, connection } from "next/server";
import { issueCsrfToken } from "@/lib/csrf";

export async function GET() {
  await connection();
  const csrfToken = await issueCsrfToken();
  return NextResponse.json(
    { csrfToken },
    { headers: { "Cache-Control": "no-store" } },
  );
}