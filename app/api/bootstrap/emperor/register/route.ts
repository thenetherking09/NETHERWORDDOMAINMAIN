import { NextResponse } from "next/server";

export const runtime = "nodejs";

/**
 * The former one-time Emperor/founder bootstrap is retired.
 * Account creation now happens through the standard Signet registration flow.
 */
export async function POST() {
  return NextResponse.json(
    { error: "This account bootstrap endpoint has been retired. Use standard Signet registration." },
    { status: 410 },
  );
}
