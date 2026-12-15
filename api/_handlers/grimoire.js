import { createHash } from "node:crypto";
import { supabaseRequest, json, methodNotAllowed, cleanString, consumeRateLimit, getClientIp } from "../_lib/supabase.js";

const COOKIE_NAME = "nether-member-session";
const ITEM_TYPES = new Set(["image", "clip", "oracle_response", "story"]);

function hashSecret(value) {
    return createHash("sha256").update(value).digest("hex");
}

function readCookie(req) {
    const parts = String(req.headers.cookie || "").split(";");
    const item = parts.map(part => part.trim()).find(part => part.startsWith(COOKIE_NAME + "="));
    if (!item) return "";
    try { return decodeURIComponent(item.slice(COOKIE_NAME.length + 1)); }
    catch { return ""; }
}

async function getMember(req) {
    const token = readCookie(req);
    if (!token) return null;

    const tokenHash = hashSecret(token);
    const { data: sessions } = await supabaseRequest(
        `member_sessions?select=member_id&token_hash=eq.${encodeURIComponent(tokenHash)}&expires_at=gt.${encodeURIComponent(new Date().toISOString())}&limit=1`,
        { method: "GET" }
    );
    const session = Array.isArray(sessions) ? sessions[0] : null;
    if (!session) return null;

    const { data: members } = await supabaseRequest(
        `members?select=id,status,is_banned&id=eq.${encodeURIComponent(session.member_id)}&limit=1`,
        { method: "GET" }
    );
    const member = Array.isArray(members) ? members[0] : null;
    if (!member || member.status !== "active" || member.is_banned) return null;
    return member;
}

export default async function handler(req, res) {
    try {
        const member = await getMember(req);
        if (!member) return json(res, 401, { success: false, error: "Restore your signet session to access the Grimoire." });

        if (req.method === "GET") {
            const { data } = await supabaseRequest(
                `member_saved_items?select=id,item_type,item_key,payload,created_at&member_id=eq.${encodeURIComponent(member.id)}&order=created_at.desc`,
                { method: "GET" }
            );
            return json(res, 200, { success: true, items: Array.isArray(data) ? data : [] });
        }

        if (req.method !== "POST" && req.method !== "DELETE") {
            return methodNotAllowed(res, ["GET", "POST", "DELETE"]);
        }

        const allowed = await consumeRateLimit(`grimoire:${getClientIp(req)}`, 60, 60);
        if (!allowed) return json(res, 429, { success: false, error: "Too many Grimoire actions. Try again shortly." }, { "Retry-After": "60" });

        const itemType = cleanString(req.body?.itemType, 30);
        const itemKey = cleanString(req.body?.itemKey, 200);
        if (!ITEM_TYPES.has(itemType) || !itemKey) {
            return json(res, 400, { success: false, error: "Choose a valid item type and item key." });
        }

        const filter = `member_id=eq.${encodeURIComponent(member.id)}&item_type=eq.${encodeURIComponent(itemType)}&item_key=eq.${encodeURIComponent(itemKey)}`;

        if (req.method === "DELETE" || req.body?.action === "remove") {
            await supabaseRequest(`member_saved_items?${filter}`, {
                method: "DELETE",
                headers: { Prefer: "return=minimal" }
            });
            return json(res, 200, { success: true, removed: true });
        }

        const payload = req.body?.payload === undefined ? {} : req.body.payload;
        if (!payload || typeof payload !== "object" || Array.isArray(payload) || JSON.stringify(payload).length > 10000) {
            return json(res, 400, { success: false, error: "Saved item details must be a small JSON object." });
        }

        const { data } = await supabaseRequest(
            `member_saved_items?on_conflict=member_id,item_type,item_key`,
            {
                method: "POST",
                headers: { Prefer: "resolution=merge-duplicates,return=representation" },
                body: JSON.stringify({
                    member_id: member.id,
                    item_type: itemType,
                    item_key: itemKey,
                    payload
                })
            }
        );
        return json(res, 200, { success: true, item: Array.isArray(data) ? data[0] : data });
    } catch (error) {
        console.error("Grimoire error:", error);
        return json(res, 500, { success: false, error: "Unable to update the Grimoire." });
    }
}
