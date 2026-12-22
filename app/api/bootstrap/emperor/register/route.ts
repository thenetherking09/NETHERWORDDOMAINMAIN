import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

const SOVEREIGN_SIGNET = "NETHERWORLD DOMAIN EMPEROR";
const PASSWORD_MIN = 12;
const NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0",
  Pragma: "no-cache",
};

function json(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE_HEADERS });
}

function digest(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function accountEmail(signet: string): string {
  return `signet-${digest(signet.toLocaleLowerCase("en-US"))}@accounts.netherworld.invalid`;
}

function validOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    const allowed = new Set([request.nextUrl.origin]);
    const configured = process.env.NEXT_PUBLIC_SITE_URL;
    if (configured) allowed.add(new URL(configured).origin);
    return allowed.has(new URL(origin).origin);
  } catch {
    return false;
  }
}

function validSecret(supplied: string, expected: string): boolean {
  const left = Buffer.from(supplied, "utf8");
  const right = Buffer.from(expected, "utf8");
  return left.length === right.length && left.length >= 32 && timingSafeEqual(left, right);
}

export async function POST(request: NextRequest) {
  if (!validOrigin(request)) {
    return json({ error: "Founder setup origin verification failed." }, 403);
  }

  const bootstrapSecret = process.env.NETHER_EMPEROR_BOOTSTRAP_KEY;
  if (!bootstrapSecret || bootstrapSecret.length < 32) {
    console.error("Founder bootstrap is not configured with a 32+ character server secret.");
    return json({ error: "Founder setup is not configured. Contact the deployment administrator." }, 503);
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json() as Record<string, unknown>;
  } catch {
    return json({ error: "Invalid founder setup request." }, 400);
  }

  const suppliedSecret = typeof body.bootstrapKey === "string" ? body.bootstrapKey : "";
  const password = typeof body.password === "string" ? body.password : "";

  if (!validSecret(suppliedSecret, bootstrapSecret)) {
    return json({ error: "Founder setup authorization failed." }, 403);
  }
  if (password.length < PASSWORD_MIN || password.length > 128) {
    return json({ error: `Choose a permanent password between ${PASSWORD_MIN} and 128 characters.` }, 400);
  }

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch (error) {
    console.error("Founder bootstrap admin client is unavailable:", error);
    return json({ error: "Account service unavailable. Please try again later." }, 503);
  }

  const email = accountEmail(SOVEREIGN_SIGNET);
  const recoveryKey = randomBytes(24).toString("base64url");

  try {
    // Refuse to create a second founder account if the reserved Signet already exists.
    const { data: existing, error: lookupError } = await admin
      .from("profiles")
      .select("id")
      .ilike("signet", SOVEREIGN_SIGNET)
      .limit(1)
      .maybeSingle();
    if (lookupError) throw lookupError;
    if (existing) {
      return json({ error: "The founder Signet already exists. The one-time setup cannot be repeated." }, 409);
    }

    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: {
        display_name: SOVEREIGN_SIGNET,
        auth_provider: "signet_password",
        founder_bootstrap: true,
      },
    });
    if (createError || !created.user) {
      if (createError?.message.toLowerCase().includes("already")) {
        return json({ error: "The founder account already exists. The one-time setup cannot be repeated." }, 409);
      }
      throw createError ?? new Error("Founder account could not be created.");
    }

    const memberId = created.user.id;
    const { error: recoveryError } = await admin
      .from("profiles")
      .update({ recovery_key_hash: digest(recoveryKey) })
      .eq("id", memberId);
    if (recoveryError) {
      await admin.auth.admin.deleteUser(memberId);
      throw recoveryError;
    }

    // This database function atomically checks sovereign uniqueness and grants
    // the permanent Emperor title plus SOVEREIGN authority.
    const { error: bootstrapError } = await admin.rpc("bootstrap_sovereign", {
      p_member_id: memberId,
    });
    if (bootstrapError) {
      await admin.auth.admin.deleteUser(memberId);
      if (bootstrapError.message.toLowerCase().includes("already been initialized")) {
        return json({ error: "Sovereign authority has already been initialized. Founder setup is permanently closed." }, 409);
      }
      throw bootstrapError;
    }

    let sessionOpened = false;
    try {
      const supabase = await createClient();
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      sessionOpened = !error;
      if (error) console.error("Founder Signet session could not be opened:", error.message);
    } catch (error) {
      console.error("Founder Signet session could not be opened:", error);
    }

    return json({
      ok: true,
      signet: SOVEREIGN_SIGNET,
      title: "Emperor",
      recoveryKey,
      recoveryKeyNotice: sessionOpened
        ? "Save this recovery key now. It is shown only once and is separate from your bootstrap key."
        : "Your Emperor account was created. Save this recovery key now, then sign in using the reserved Signet and your permanent password.",
    });
  } catch (error) {
    console.error("One-time founder bootstrap failed:", error);
    return json({ error: "Founder setup could not be completed. Please check the server configuration and try again." }, 500);
  }
}
