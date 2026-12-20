import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

type TelegramUser = {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
  photo_url?: string;
  auth_date: number;
  hash: string;
};

function verifyTelegramPayload(user: TelegramUser, token: string): boolean {
  if (!Number.isSafeInteger(user.id) || user.id <= 0) return false;
  if (!Number.isInteger(user.auth_date) || Math.abs(Date.now() / 1000 - user.auth_date) > 300) return false;
  if (!/^[a-f0-9]{64}$/i.test(user.hash)) return false;
  const check = Object.entries(user)
    .filter(([key, value]) => key !== "hash" && value !== undefined && value !== null)
    .map(([key, value]) => `${key}=${String(value)}`)
    .sort()
    .join("\n");
  const secret = createHash("sha256").update(token).digest();
  const expected = createHmac("sha256", secret).update(check).digest();
  const supplied = Buffer.from(user.hash, "hex");
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  const configured = process.env.NEXT_PUBLIC_SITE_URL;
  try {
    if (!origin || !configured || new URL(origin).origin !== new URL(configured).origin) {
      return NextResponse.json({ error: "Request origin rejected." }, { status: 403 });
    }
  } catch {
    return NextResponse.json({ error: "Request origin rejected." }, { status: 403 });
  }

  let memberId: string | undefined;
  try {
    const supabase = await createClient();
    const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
    memberId = claimsError ? undefined : claimsData?.claims?.sub;
  } catch (error) {
    // Fail closed when the session cannot be verified (for example, an
    // unavailable auth backend); never continue with Telegram linking.
    console.error("Telegram link session verification failed:", error);
    return NextResponse.json({ error: "Your Signet session could not be verified. Please sign in again." }, { status: 503 });
  }
  if (!memberId) return NextResponse.json({ error: "Sign in before linking Telegram." }, { status: 401 });

  const token = process.env.TELEGRAM_TOKEN;
  if (!token) return NextResponse.json({ error: "Telegram linking is not configured." }, { status: 503 });

  let user: TelegramUser;
  try {
    user = await request.json() as TelegramUser;
  } catch {
    return NextResponse.json({ error: "Invalid Telegram identity." }, { status: 400 });
  }
  if (!verifyTelegramPayload(user, token)) {
    return NextResponse.json({ error: "Telegram identity could not be verified." }, { status: 401 });
  }

  const admin = createAdminClient();
  const { data: existing, error: lookupError } = await admin
    .from("telegram_identity_links")
    .select("member_id")
    .eq("telegram_user_id", user.id)
    .maybeSingle();
  if (lookupError) return NextResponse.json({ error: "Could not verify existing Telegram link." }, { status: 500 });
  if (existing && existing.member_id !== memberId) {
    return NextResponse.json({ error: "This Telegram account is already linked to another Signet." }, { status: 409 });
  }

  const { data: memberLink, error: memberLookupError } = await admin
    .from("telegram_identity_links")
    .select("telegram_user_id")
    .eq("member_id", memberId)
    .maybeSingle();
  if (memberLookupError) return NextResponse.json({ error: "Could not verify your current Telegram link." }, { status: 500 });
  if (memberLink && Number(memberLink.telegram_user_id) !== user.id) {
    return NextResponse.json({ error: "This Signet already has a different Telegram account linked. Unlink it first." }, { status: 409 });
  }

  const values = {
    telegram_user_id: user.id,
    member_id: memberId,
    username: typeof user.username === "string" ? user.username.slice(0, 64) : null,
    first_name: typeof user.first_name === "string" ? user.first_name.slice(0, 60) : null,
    last_name: typeof user.last_name === "string" ? user.last_name.slice(0, 60) : null,
    photo_url: typeof user.photo_url === "string" ? user.photo_url.slice(0, 500) : null,
    last_seen_at: new Date().toISOString(),
  };
  const { error: saveError } = await admin.from("telegram_identity_links").upsert(values, { onConflict: "telegram_user_id" });
  if (saveError) return NextResponse.json({ error: "Telegram could not be linked. Please try again." }, { status: 500 });

  return NextResponse.json({ ok: true });
}
