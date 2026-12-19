import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { supabaseRequest, json, methodNotAllowed, cleanString, consumeRateLimit, getClientIp } from "../_lib/supabase.js";

const SESSION_COOKIE = "nether-member-session";
const SESSION_DAYS = 30;

function hashSecret(value) {
    return createHash("sha256").update(value).digest("hex");
}

function getCookie(req, name) {
    const cookies = String(req.headers.cookie || "").split(";");
    const entry = cookies.map(part => part.trim()).find(part => part.startsWith(name + "="));
    return entry ? decodeURIComponent(entry.slice(name.length + 1)) : "";
}

function setSessionCookie(res, token, req) {
    const secure = req.headers["x-forwarded-proto"] === "https" ? "; Secure" : "";
    res.setHeader("Set-Cookie", `${SESSION_COOKIE}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSION_DAYS * 86400}${secure}`);
}

function clearSessionCookie(res) {
    res.setHeader("Set-Cookie", `${SESSION_COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`);
}

function safeMember(member) {
    return {
        id: member.id,
        signet: member.signet,
        displayName: member.display_name || member.signet,
        joinedAt: member.joined_at,
        lastSeenAt: member.last_seen_at,
        status: member.status,
        isFlagged: member.is_flagged,
        isBanned: member.is_banned
    };
}

async function createSession(memberId, req, res) {
    const token = randomBytes(32).toString("base64url");
    const expiresAt = new Date(Date.now() + SESSION_DAYS * 86400000).toISOString();
    await supabaseRequest("member_sessions", {
        method: "POST",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify({
            member_id: memberId,
            token_hash: hashSecret(token),
            expires_at: expiresAt
        })
    });
    setSessionCookie(res, token, req);
}

async function loadMemberFromSession(req) {
    const token = getCookie(req, SESSION_COOKIE);
    if (!token) return null;

    const tokenHash = hashSecret(token);
    const { data: sessions } = await supabaseRequest(
        `member_sessions?select=id,member_id&token_hash=eq.${encodeURIComponent(tokenHash)}&expires_at=gt.${encodeURIComponent(new Date().toISOString())}&limit=1`,
        { method: "GET" }
    );
    const session = Array.isArray(sessions) ? sessions[0] : null;
    if (!session) return null;

    await supabaseRequest(`member_sessions?id=eq.${encodeURIComponent(session.id)}`, {
        method: "PATCH",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ last_seen_at: new Date().toISOString() })
    });

    const { data: members } = await supabaseRequest(
        `members?select=id,signet,display_name,joined_at,last_seen_at,status,is_flagged,is_banned&id=eq.${encodeURIComponent(session.member_id)}&limit=1`,
        { method: "GET" }
    );
    const member = Array.isArray(members) ? members[0] : null;
    if (!member || member.is_banned || member.status !== "active") return null;
    return member;
}

export default async function handler(req, res) {
    try {
        if (req.method === "GET") {
            const member = await loadMemberFromSession(req);
            if (!member) return json(res, 200, { success: true, authenticated: false, member: null });
            return json(res, 200, { success: true, authenticated: true, member: safeMember(member) });
        }

        if (req.method === "DELETE") {
            const token = getCookie(req, SESSION_COOKIE);
            if (token) {
                await supabaseRequest(`member_sessions?token_hash=eq.${encodeURIComponent(hashSecret(token))}`, {
                    method: "DELETE",
                    headers: { Prefer: "return=minimal" }
                });
            }
            clearSessionCookie(res);
            return json(res, 200, { success: true });
        }

        if (req.method !== "POST") return methodNotAllowed(res, ["GET", "POST", "DELETE"]);

        const allowed = await consumeRateLimit(`members:${getClientIp(req)}`, 60, 10);
        if (!allowed) return json(res, 429, { success: false, error: "Too many signet attempts. Please try again shortly." }, { "Retry-After": "60" });

        const mode = cleanString(req.body?.mode, 20) || "register";
        const signet = cleanString(req.body?.signet, 100);
        if (!signet) return json(res, 400, { success: false, error: "Missing signet." });

        let member;
        let recoveryKey = null;
        let sovereignBound = false;
        let bootstrapWarning = null;
        const canonicalEmperorSignet = "NETHERWORLD DOMAIN EMPEROR";
        const isCanonicalSignetFamily = signet.toUpperCase() === canonicalEmperorSignet;
        if (isCanonicalSignetFamily && signet !== canonicalEmperorSignet) {
            return json(res, 403, { success:false, error:"The reserved Emperor Signet must use its exact canonical spelling." });
        }
        const isEmperorSignet = isCanonicalSignetFamily;

        if (mode === "register" && isEmperorSignet) {
            const expectedSecret = String(process.env.NETHER_EMPEROR_BOOTSTRAP_KEY || "");
            const suppliedSecret = String(req.body?.bootstrapKey || "");
            if (!expectedSecret) {
                return json(res, 503, { success:false, error:"The one-time Founder Signet key is not configured." });
            }
            const expected = Buffer.from(expectedSecret, "utf8");
            const supplied = Buffer.from(suppliedSecret, "utf8");
            if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) {
                return json(res, 403, { success:false, error:"Founder Signet verification failed." });
            }
        }

        if (mode === "register") {
            await supabaseRequest("rpc/register_member", {
                method: "POST",
                body: JSON.stringify({ p_signet: signet })
            });

            const { data: members } = await supabaseRequest(
                `members?select=id,signet,display_name,joined_at,last_seen_at,status,is_flagged,is_banned,recovery_key_hash&signet=eq.${encodeURIComponent(signet)}&limit=1`,
                { method: "GET" }
            );
            member = Array.isArray(members) ? members[0] : null;
            if (!member) return json(res, 404, { success: false, error: "Signet not found." });
            if (member.is_banned || member.status !== "active") {
                return json(res, 403, { success: false, error: "This soul cannot currently enter the realm." });
            }
            if (member.recovery_key_hash) {
                return json(res, 409, { success: false, error: "This signet already has a recovery key. Restore it with that key instead." });
            }

            recoveryKey = "NK-" + randomBytes(24).toString("base64url");
            const { data: claimed } = await supabaseRequest(
                `members?select=id,signet,display_name,joined_at,last_seen_at,status,is_flagged,is_banned,recovery_key_hash&signet=eq.${encodeURIComponent(signet)}&recovery_key_hash=is.null`,
                {
                    method: "PATCH",
                    headers: { Prefer: "return=representation" },
                    body: JSON.stringify({
                        recovery_key_hash: hashSecret(recoveryKey),
                        recovery_key_created_at: new Date().toISOString()
                    })
                }
            );
            member = Array.isArray(claimed) ? claimed[0] : null;
            if (!member) return json(res, 409, { success: false, error: "This signet has just been claimed. Restore it with its recovery key." });

            if (isEmperorSignet) {
                try {
                    await supabaseRequest("rpc/castle_bootstrap_sovereign", {
                        method:"POST",
                        body:JSON.stringify({ p_member_id:member.id, p_signet:canonicalEmperorSignet })
                    });
                    sovereignBound = true;
                } catch (error) {
                    console.error("Founder Signet binding failed after registration:", error);
                    bootstrapWarning = "Your Signet is registered, but sovereign binding did not finish. Save your recovery key and use Imperial Signet Binding in the Chamber of Souls.";
                }
            }
        } else if (mode === "recover") {
            const recoveryInput = cleanString(req.body?.recoveryKey, 120);
            if (!recoveryInput) return json(res, 400, { success: false, error: "Enter your recovery key." });

            const { data: members } = await supabaseRequest(
                `members?select=id,signet,display_name,joined_at,last_seen_at,status,is_flagged,is_banned,recovery_key_hash&signet=eq.${encodeURIComponent(signet)}&limit=1`,
                { method: "GET" }
            );
            member = Array.isArray(members) ? members[0] : null;
            if (!member?.recovery_key_hash) return json(res, 401, { success: false, error: "Signet or recovery key is incorrect." });

            const expected = Buffer.from(member.recovery_key_hash, "hex");
            const supplied = Buffer.from(hashSecret(recoveryInput), "hex");
            if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) {
                return json(res, 401, { success: false, error: "Signet or recovery key is incorrect." });
            }

            // Recovery is an account restore: revoke sessions on previous devices.
            await supabaseRequest(`member_sessions?member_id=eq.${encodeURIComponent(member.id)}`, {
                method: "DELETE",
                headers: { Prefer: "return=minimal" }
            });
        } else {
            return json(res, 400, { success: false, error: "Invalid signet action." });
        }

        if (member.is_banned || member.status !== "active") {
            return json(res, 403, { success: false, error: "This soul cannot currently enter the realm." });
        }

        await createSession(member.id, req, res);
        return json(res, 200, {
            success: true,
            authenticated: true,
            member: safeMember(member),
            ...(recoveryKey ? { recoveryKey, recoveryKeyNotice: "Save this key somewhere private. It will not be shown again." } : {}),
            ...(isEmperorSignet ? { sovereignBound, ...(bootstrapWarning ? { bootstrapWarning } : {}) } : {})
        });
    } catch (error) {
        console.error("Member account error:", error);
        const status = Number(error.status) === 503 ? 503 : 500;
        return json(res, status, { success: false, error: status === 503 ? error.message : "Unable to access the soul profile." });
    }
}
