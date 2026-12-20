import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

const SIGNET_PATTERN = /^[A-Za-z0-9][A-Za-z0-9 ._-]{1,39}$/;
const PASSWORD_MIN = 12;

function digest(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function accountEmail(signet: string): string {
  return `signet-${digest(signet.toLocaleLowerCase("en-US"))}@accounts.netherworld.invalid`;
}

function safeEqualHex(left: string, right: string): boolean {
  if (!/^[a-f0-9]{64}$/i.test(left) || !/^[a-f0-9]{64}$/i.test(right)) return false;
  const a = Buffer.from(left, "hex");
  const b = Buffer.from(right, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

function jsonError(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

function validateOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  const configured = process.env.NEXT_PUBLIC_SITE_URL;
  try {
    return Boolean(origin && configured && new URL(origin).origin === new URL(configured).origin);
  } catch {
    return false;
  }
}

export async function POST(request: NextRequest) {
  if (!validateOrigin(request)) return jsonError("Signet origin verification failed.", 403);

  let body: Record<string, unknown>;
  try {
    body = await request.json() as Record<string, unknown>;
  } catch {
    return jsonError("Invalid Signet request.");
  }

  const mode = body.mode;
  const signet = typeof body.signet === "string" ? body.signet.trim() : "";
  const password = typeof body.password === "string" ? body.password : "";

  if (!SIGNET_PATTERN.test(signet)) {
    return jsonError("Signet names must be 2–40 characters and use letters, numbers, spaces, dots, underscores or hyphens.");
  }

  if (mode === "register" && signet.toLocaleUpperCase("en-US") === "NETHERWORLD DOMAIN EMPEROR") {
    return jsonError("The Emperor Signet is reserved for the one-time founder bootstrap.", 403);
  }

  if ((mode === "register" || mode === "recover") && (password.length < PASSWORD_MIN || password.length > 128)) {
    return jsonError(`Choose a password between ${PASSWORD_MIN} and 128 characters.`);
  }
  if ((mode === "login" || mode === "recover") && !password) {
    return jsonError("Enter your password.");
  }
  if (mode === "recover" && typeof body.recoveryKey !== "string") {
    return jsonError("Enter your recovery key.");
  }
  if (!["register", "login", "recover"].includes(String(mode))) {
    return jsonError("Unknown Signet operation.");
  }

  const admin = createAdminClient();
  const normalized = signet.toLocaleLowerCase("en-US");
  const email = accountEmail(normalized);

  try {
    if (mode === "register") {
      const { data: existing, error: lookupError } = await admin
        .from("profiles")
        .select("id")
        .ilike("signet", signet)
        .limit(1)
        .maybeSingle();
      if (lookupError) throw lookupError;
      if (existing) return jsonError("That Signet name is already inscribed. Choose another.", 409);

      const recoveryKey = randomBytes(24).toString("base64url");
      const { data: created, error: createError } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: {
          display_name: signet,
          auth_provider: "signet_password",
        },
      });
      if (createError || !created.user) {
        if (createError?.message.toLowerCase().includes("already")) {
          return jsonError("That Signet is already registered. Sign in or recover its password.", 409);
        }
        throw createError ?? new Error("The Signet could not be created.");
      }

      const { error: profileError } = await admin
        .from("profiles")
        .update({
          display_name: signet,
          signet,
          recovery_key_hash: digest(recoveryKey),
        })
        .eq("id", created.user.id);
      if (profileError) {
        await admin.auth.admin.deleteUser(created.user.id);
        throw profileError;
      }

      const supabase = await createClient();
      const { error: sessionError } = await supabase.auth.signInWithPassword({ email, password });
      if (sessionError) throw new Error("Your Signet was created, but its session could not be opened. Please sign in.");

      return NextResponse.json({ ok: true, recoveryKey, recoveryKeyNotice: "Save this recovery key now. It will not be shown again." });
    }

    const { data: profile, error: profileLookupError } = await admin
      .from("profiles")
      .select("id, account_status, recovery_key_hash")
      .ilike("signet", signet)
      .limit(1)
      .maybeSingle();
    if (profileLookupError) throw profileLookupError;
    if (!profile) return jsonError("Signet or credentials are incorrect.", 401);
    if (profile.account_status !== "ACTIVE") return jsonError("This Signet is restricted. Contact an authorized Castle administrator.", 403);

    if (mode === "recover") {
      const suppliedKey = (body.recoveryKey as string).trim();
      if (!profile.recovery_key_hash || !safeEqualHex(profile.recovery_key_hash, digest(suppliedKey))) {
        return jsonError("The Signet or recovery key is incorrect.", 401);
      }

      const nextRecoveryKey = randomBytes(24).toString("base64url");
      const { error: passwordError } = await admin.auth.admin.updateUserById(profile.id, { password });
      if (passwordError) throw passwordError;

      const { error: rotateError } = await admin
        .from("profiles")
        .update({ recovery_key_hash: digest(nextRecoveryKey) })
        .eq("id", profile.id);
      if (rotateError) throw rotateError;

      const supabase = await createClient();
      const { error: sessionError } = await supabase.auth.signInWithPassword({ email, password });
      if (sessionError) throw new Error("Password changed. Please sign in again.");

      return NextResponse.json({
        ok: true,
        recoveryKey: nextRecoveryKey,
        recoveryKeyNotice: "Your password was reset. Save your newly rotated recovery key; the previous key is no longer valid.",
      });
    }

    const supabase = await createClient();
    const { error: signInError } = await supabase.auth.signInWithPassword({ email, password });
    if (signInError) return jsonError("Signet or password is incorrect.", 401);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Signet authentication failed:", error);
    return jsonError(error instanceof Error ? error.message : "Signet authentication failed.", 500);
  }
}
