import { NextResponse } from "next/server";

export const runtime = "nodejs";

const RETIRED_MESSAGE =
  "This account bootstrap endpoint has been retired. Use standard Signet registration.";

export async function POST() {
  return NextResponse.json(
    { error: RETIRED_MESSAGE },
    {
      status: 410,
      headers: {
        "Cache-Control": "private, no-store, max-age=0",
        Pragma: "no-cache",
      },
    },
  );
}
