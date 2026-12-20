import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

const SOVEREIGN_SIGNET = "NETHERWORLD DOMAIN EMPEROR";

function isSameOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");

  if (!origin || !host) return false;

  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

function safelyMatchesSecret(provided: string, expected: string): boolean {
  const providedBytes = Buffer.from(provided, "utf8");
  const expectedBytes = Buffer.from(expected, "utf8");

  return (
    providedBytes.length === expectedBytes.length &&
    timingSafeEqual(providedBytes, expectedBytes)
  );
}

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) {
    return NextResponse.json({ error: "Request origin rejected." }, { status: 403 });
  }

  if (!request.headers.get("content-type")?.includes("application/json")) {
    return NextResponse.json({ error: "JSON request required." }, { status: 415 });
  }

  const expectedSecret = process.env.NETHER_EMPEROR_BOOTSTRAP_KEY;
  if (!expectedSecret || expectedSecret.length < 32) {
    return NextResponse.json(
      { error: "Founder bootstrap is not configured." },
      { status: 503 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const payload = body as Record<string, unknown>;
  const bootstrapKey =
    typeof payload.bootstrapKey === "string" ? payload.bootstrapKey : "";
  const signet = typeof payload.signet === "string" ? payload.signet : "";

  if (signet !== SOVEREIGN_SIGNET || !safelyMatchesSecret(bootstrapKey, expectedSecret)) {
    return NextResponse.json({ error: "Founder credentials could not be verified." }, { status: 403 });
  }

  const sessionClient = await createClient();
  const { data: claimsData, error: claimsError } = await sessionClient.auth.getClaims();
  const claims = claimsData?.claims;

  if (claimsError || !claims?.sub) {
    return NextResponse.json({ error: "A verified member session is required." }, { status: 401 });
  }

  try {
    const adminClient = createAdminClient();
    const { error } = await adminClient.rpc("bootstrap_sovereign", {
      p_member_id: claims.sub,
    });

    if (error) {
      const alreadyInitialized = error.message.toLowerCase().includes("already been initialized");
      return NextResponse.json(
        {
          error: alreadyInitialized
            ? "Sovereign authority has already been initialized."
            : "Founder bootstrap could not be completed. Confirm the database SQL has been installed.",
        },
        { status: alreadyInitialized ? 409 : 500 },
      );
    }

    return NextResponse.json({
      ok: true,
      message: "The one-time founder sovereign appointment has been completed.",
    });
  } catch {
    return NextResponse.json(
      { error: "Founder bootstrap server configuration is incomplete." },
      { status: 503 },
    );
  }
}
