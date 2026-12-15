import crypto from "crypto";
import { supabaseRequest, json, consumeRateLimit, getClientIp } from "./supabase.js";

const COOKIE_NAME = "nether_admin_session";
const SESSION_SECONDS = 24 * 60 * 60;

function hashToken(token) {
    return crypto.createHash("sha256").update(token).digest("hex");
}

function safeEqual(a, b) {
    const left = Buffer.from(String(a || ""));
    const right = Buffer.from(String(b || ""));
    return left.length === right.length && crypto.timingSafeEqual(left, right);
}

export function readCookie(req, name) {
    const cookie = req.headers.cookie || "";
    const match = cookie.match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`));
    return match ? decodeURIComponent(match[1]) : "";
}

function makeCookie(token, req) {
    const secure = req?.headers?.["x-forwarded-proto"] === "https" ? "; Secure" : "";
    return `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly${secure}; SameSite=Lax; Max-Age=${SESSION_SECONDS}`;
}

export function clearCookie(req) {
    const secure = req?.headers?.["x-forwarded-proto"] === "https" ? "; Secure" : "";
    return `${COOKIE_NAME}=; Path=/; HttpOnly${secure}; SameSite=Lax; Max-Age=0`;
}

export function isPreviewAdminMode() {
    return !process.env.NETHER_ADMIN_CODE && !process.env.SUPABASE_URL && !process.env.NEXT_PUBLIC_SUPABASE_URL;
}

export async function loginAdmin(code, req, options = {}) {
    const loginKey = `admin-login:${getClientIp(req)}`;
    const allowed = await consumeRateLimit(loginKey, 600, 8);
    if (!allowed) {
        const error = new Error("Too many admin login attempts. Try again later.");
        error.status = 429;
        throw error;
    }

    const expected = process.env.NETHER_ADMIN_CODE;
    if (expected) {
        if (!safeEqual(code, expected)) return null;
    } else if (isPreviewAdminMode() && options.previewEnter) {
        // Preview-only convenience when neither Supabase nor NETHER_ADMIN_CODE is set.
    } else {
        const error = new Error("Admin authentication is not configured. Set NETHER_ADMIN_CODE.");
        error.status = 503;
        throw error;
    }

    await supabaseRequest("rpc/purge_expired_admin_sessions", {
        method: "POST",
        body: "{}"
    });

    const token = crypto.randomBytes(32).toString("hex");
    const tokenHash = hashToken(token);
    const expiresAt = new Date(Date.now() + SESSION_SECONDS * 1000).toISOString();

    await supabaseRequest("admin_sessions", {
        method: "POST",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ token_hash: tokenHash, expires_at: expiresAt })
    });

    return { token, cookie: makeCookie(token, req) };
}

export async function requireAdmin(req, res, { silent = false } = {}) {
    const token = readCookie(req, COOKIE_NAME);
    if (!token) {
        if (!silent) json(res, 401, { success: false, error: "Unauthorized." });
        return null;
    }

    const tokenHash = hashToken(token);
    const query = `admin_sessions?select=id,expires_at&token_hash=eq.${encodeURIComponent(tokenHash)}&expires_at=gt.${encodeURIComponent(new Date().toISOString())}&limit=1`;
    const { data } = await supabaseRequest(query, { method: "GET" });

    if (!Array.isArray(data) || !data[0]) {
        if (!silent) json(res, 401, { success: false, error: "Admin session expired." });
        return null;
    }

    await supabaseRequest(`admin_sessions?id=eq.${encodeURIComponent(data[0].id)}`, {
        method: "PATCH",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ last_seen_at: new Date().toISOString() })
    });

    return data[0];
}

export async function logoutAdmin(req) {
    const token = readCookie(req, COOKIE_NAME);
    if (!token) return;
    const tokenHash = hashToken(token);
    await supabaseRequest(`admin_sessions?token_hash=eq.${encodeURIComponent(tokenHash)}`, {
        method: "DELETE"
    });
}
