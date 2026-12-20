import { createHmac, createHash, randomBytes, timingSafeEqual } from "node:crypto";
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

function safeText(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function verifyTelegramPayload(user: TelegramUser, botToken: string): boolean {
  if (!Number.isSafeInteger(user.id) || user.id <= 0) return false;
  if (!Number.isInteger(user.auth_date) || Math.abs(Date.now() / 1000 - user.auth_date) > 600) return false;
  if (!/^[a-f0-9]{64}$/i.test(user.hash)) return false;

  const entries = Object.entries(user)
    .filter(([key, value]) => key !== "hash" && value !== undefined && value !== null)
    .map(([key, value]) => `${key}=${String(value)}`)
    .sort();
  const checkString = entries.join("\n");
  const secret = createHash("sha256").update(botToken).digest();
  const expected = createHmac("sha256", secret).update(checkString).digest();
  const supplied = Buffer.from(user.hash, "hex");
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character] ?? character);
}

async function notifySovereign(user: TelegramUser, displayName: string, isNew: boolean) {
  const token = process.env.TELEGRAM_TOKEN;
  const chatId = process.env.TELEGRAM_PERSONAL_CHAT_ID || process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) return;

  const username = user.username ? `@${escapeHtml(user.username)}` : "not provided";
  const fullName = [user.first_name, user.last_name].filter(Boolean).join(" ");
  const text = [
    isNew ? "🏰 <b>New member entered Netherworld Castle</b>" : "🔑 <b>Member signed into Netherworld Castle</b>",
    `Name: ${escapeHtml(displayName)}`,
    `Telegram: ${escapeHtml(fullName)} (${username})`,
    `Telegram ID: <code>${user.id}</code>`,
    `Time: ${new Date().toISOString()}`,
  ].join("\n");

  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text, parse_mode: "HTML", disable_web_page_preview: true }),
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) {
      console.error("Telegram sign-in notification failed:", response.status);
    }
  } catch (error) {
    console.error("Telegram sign-in notification could not be delivered:", error);
  }
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  const configuredOrigin = process.env.NEXT_PUBLIC_SITE_URL;
  try {
    if (!origin || !configuredOrigin || new URL(origin).origin !== new URL(configuredOrigin).origin) {
      return NextResponse.json({ error: "Signet origin verification failed." }, { status: 403 });
    }
  } catch {
    return NextResponse.json({ error: "Signet origin verification failed." }, { status: 403 });
  }

  const botToken = process.env.TELEGRAM_TOKEN;
  if (!botToken) {
    return NextResponse.json({ error: "Telegram authentication is not configured." }, { status: 503 });
  }

  let user: TelegramUser;
  let signetName = "";
  try {
    const payload = await request.json() as Record<string, unknown>;
    signetName = safeText(payload.signet_name, 80).replace(/[\\u0000-\\u001f\\u007f]/g, "");
    const telegramPayload = { ...payload };
    delete telegramPayload.signet_name;
    user = telegramPayload as unknown as TelegramUser;
  } catch {
    return NextResponse.json({ error: "Invalid Telegram response." }, { status: 400 });
  }

  // Verify Telegram's signed identity before validating user-editable profile fields.
  // Invalid/unsigned identities must consistently fail with 401 and never reach provisioning.
  if (!user || !verifyTelegramPayload(user, botToken)) {
    return NextResponse.json({ error: "Telegram identity could not be verified. Please try again." }, { status: 401 });
  }

  if (signetName.length < 2 || signetName.length > 80) {
    return NextResponse.json({ error: "Enter a Signet name between 2 and 80 characters." }, { status: 400 });
  }

  const firstName = safeText(user.first_name, 60);
  const lastName = safeText(user.last_name, 60);
  const username = safeText(user.username, 64);
  const photoUrl = safeText(user.photo_url, 500);
  const displayName = (firstName || username || `Telegram member ${user.id}`).slice(0, 60);
  const syntheticEmail = `telegram-${user.id}@telegram.netherworld.invalid`;

  try {
    const admin = createAdminClient();
    const { data: existingLink, error: lookupError } = await admin
      .from("telegram_identity_links")
      .select("member_id")
      .eq("telegram_user_id", user.id)
      .maybeSingle();

    if (lookupError) throw lookupError;

    let memberId = existingLink?.member_id as string | undefined;
    let isNew = false;

    if (!memberId) {
      const { data: created, error: createError } = await admin.auth.admin.createUser({
        email: syntheticEmail,
        password: randomBytes(48).toString("base64url"),
        email_confirm: true,
        user_metadata: {
          display_name: displayName,
          auth_provider: "telegram",
          telegram_user_id: String(user.id),
        },
      });

      if (createError || !created.user) {
        throw new Error("The member identity could not be provisioned. Please retry.");
      }

      memberId = created.user.id;
      isNew = true;
      const { error: linkError } = await admin.from("telegram_identity_links").insert({
        telegram_user_id: user.id,
        member_id: memberId,
        username: username || null,
        first_name: firstName || null,
        last_name: lastName || null,
        photo_url: photoUrl || null,
      });
      if (linkError) {
        await admin.auth.admin.deleteUser(memberId);
        throw linkError;
      }
    } else {
      const { error: updateError } = await admin
        .from("telegram_identity_links")
        .update({
          username: username || null,
          first_name: firstName || null,
          last_name: lastName || null,
          photo_url: photoUrl || null,
          last_seen_at: new Date().toISOString(),
        })
        .eq("telegram_user_id", user.id);
      if (updateError) throw updateError;
    }

    const { error: profileError } = await admin
      .from("profiles")
      .update({ signet: signetName })
      .eq("id", memberId);
    if (profileError) throw new Error("Your Signet name could not be saved. Please retry.");

    const { data: link, error: magicError } = await admin.auth.admin.generateLink({
      type: "magiclink",
      email: syntheticEmail,
    });
    const tokenHash = link?.properties?.hashed_token;
    if (magicError || !tokenHash) throw new Error("A secure Signet session could not be created.");

    const supabase = await createClient();
    const { error: sessionError } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: "magiclink",
    });
    if (sessionError) throw new Error("The verified Signet session could not be established.");

    await notifySovereign(user, displayName, isNew);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Telegram Signet authentication failed:", error);
    return NextResponse.json({
      error: error instanceof Error ? error.message : "Telegram Signet authentication failed.",
    }, { status: 500 });
  }
}
