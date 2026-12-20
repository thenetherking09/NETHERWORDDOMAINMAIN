import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
const EMPEROR_SIGNET = "NETHERWORLD DOMAIN EMPEROR";

function matchesSecret(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  return a.length === b.length && a.length > 0 && timingSafeEqual(a, b);
}

function accountEmail(signet: string): string {
  const digest = createHash("sha256").update(signet.toLowerCase()).digest("hex");
  return `signet-${digest}@accounts.netherworld.invalid`;
}

async function notifySovereign() {
  const token = process.env.TELEGRAM_TOKEN;
  const chatId = process.env.TELEGRAM_PERSONAL_CHAT_ID || process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) return;
  try {
    const response = await fetch("https://api.telegram.org/bot" + token + "/sendMessage", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text: "👑 <b>The Emperor has entered Netherworld Castle</b>\\nSignet: " + EMPEROR_SIGNET + "\\nTime: " + new Date().toISOString(),
        parse_mode: "HTML",
        disable_web_page_preview: true,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) console.error("Emperor Telegram notification failed:", response.status);
  } catch (error) {
    console.error("Emperor Telegram notification could not be delivered:", error);
  }
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  const configured = process.env.NEXT_PUBLIC_SITE_URL;
  try {
    if (!origin || !configured || new URL(origin).origin !== new URL(configured).origin) {
      return NextResponse.json({ error: "Founder setup origin rejected." }, { status: 403 });
    }
  } catch {
    return NextResponse.json({ error: "Founder setup origin rejected." }, { status: 403 });
  }

  if (!request.headers.get("content-type")?.includes("application/json")) {
    return NextResponse.json({ error: "JSON request required." }, { status: 415 });
  }

  const bootstrapKeyExpected = process.env.NETHER_EMPEROR_BOOTSTRAP_KEY;
  if (!bootstrapKeyExpected || bootstrapKeyExpected.length < 32) {
    return NextResponse.json({ error: "Founder bootstrap is not configured." }, { status: 503 });
  }

  let payload: Record<string, unknown>;
  try {
    payload = await request.json() as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid founder setup request." }, { status: 400 });
  }

  const bootstrapKey = typeof payload.bootstrapKey === "string" ? payload.bootstrapKey : "";
  const password = typeof payload.password === "string" ? payload.password : "";
  if (!matchesSecret(bootstrapKey, bootstrapKeyExpected)) {
    return NextResponse.json({ error: "Founder bootstrap key could not be verified." }, { status: 403 });
  }
  if (password.length < 12 || password.length > 128) {
    return NextResponse.json({ error: "Choose an Emperor password between 12 and 128 characters." }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data: existingSovereign, error: sovereignLookupError } = await admin
    .from("authority_assignments")
    .select("id")
    .eq("authority_code", "SOVEREIGN")
    .is("revoked_at", null)
    .limit(1)
    .maybeSingle();
  if (sovereignLookupError) {
    return NextResponse.json({ error: "Could not verify the sovereign registry." }, { status: 500 });
  }
  if (existingSovereign) {
    return NextResponse.json({ error: "The Emperor has already been appointed. Founder setup is permanently closed." }, { status: 409 });
  }

  const { data: existingProfile, error: profileLookupError } = await admin
    .from("profiles")
    .select("id")
    .ilike("signet", EMPEROR_SIGNET)
    .maybeSingle();
  if (profileLookupError) return NextResponse.json({ error: "Could not verify the Emperor Signet registry." }, { status: 500 });
  if (existingProfile) return NextResponse.json({ error: "The Emperor Signet already exists. Contact the database operator; do not create a second founder identity." }, { status: 409 });

  const recoveryKey = randomBytes(32).toString("base64url");
  const email = accountEmail(EMPEROR_SIGNET);
  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { display_name: EMPEROR_SIGNET, auth_provider: "signet_password", founder_setup: true },
  });
  if (createError || !created.user) {
    return NextResponse.json({ error: "The Emperor Signet could not be created. Check whether founder setup has already been attempted." }, { status: 409 });
  }

  const { error: profileError } = await admin.from("profiles").update({
    display_name: EMPEROR_SIGNET,
    signet: EMPEROR_SIGNET,
    recovery_key_hash: createHash("sha256").update(recoveryKey).digest("hex"),
  }).eq("id", created.user.id);
  if (profileError) {
    await admin.auth.admin.deleteUser(created.user.id);
    return NextResponse.json({ error: "The Emperor profile could not be initialized." }, { status: 500 });
  }

  const { error: bootstrapError } = await admin.rpc("bootstrap_sovereign", { p_member_id: created.user.id });
  if (bootstrapError) {
    await admin.auth.admin.deleteUser(created.user.id);
    const conflict = bootstrapError.message.toLowerCase().includes("already been initialized");
    return NextResponse.json({ error: conflict ? "Sovereign authority has already been initialized." : "The one-time sovereign appointment failed. The incomplete account was rolled back." }, { status: conflict ? 409 : 500 });
  }

  await notifySovereign();
  const supabase = await createClient();
  const { error: sessionError } = await supabase.auth.signInWithPassword({ email, password });
  if (sessionError) {
    return NextResponse.json({
      ok: true,
      recoveryKey,
      signInRequired: true,
      message: "Emperor authority is initialized. Sign in using the fixed Emperor Signet and the password you just chose.",
    });
  }

  return NextResponse.json({
    ok: true,
    recoveryKey,
    message: "The one-time Emperor Signet has been created and sovereign authority appointed. Save this recovery key now.",
  });
}
