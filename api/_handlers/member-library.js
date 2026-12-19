import { createHash } from "node:crypto";
import { supabaseRequest, json, methodNotAllowed, cleanString, consumeRateLimit, getClientIp } from "../_lib/supabase.js";
import { VAULT_KEYS } from "../../lib/realm-rules.mjs";

const SESSION_COOKIE = "nether-member-session";
const ITEM_TYPES = new Set(["image", "clip", "oracle_response", "story"]);
const VAULTS = new Set(VAULT_KEYS);

function hashSecret(value) {
    return createHash("sha256").update(value).digest("hex");
}

function getCookie(req, name) {
    const entry = String(req.headers.cookie || "").split(";").map(part => part.trim()).find(part => part.startsWith(name + "="));
    if (!entry) return "";
    try { return decodeURIComponent(entry.slice(name.length + 1)); } catch { return ""; }
}

function sameOrigin(req) {
    const origin = req.headers.origin;
    if (!origin) return true;
    try { return new URL(origin).host === req.headers.host; } catch { return false; }
}

async function getMember(req) {
    const token = getCookie(req, SESSION_COOKIE);
    if (!token) return null;
    const tokenHash = hashSecret(token);
    const { data: sessions } = await supabaseRequest(
        `member_sessions?select=id,member_id&token_hash=eq.${encodeURIComponent(tokenHash)}&expires_at=gt.${encodeURIComponent(new Date().toISOString())}&limit=1`
    );
    const session = Array.isArray(sessions) ? sessions[0] : null;
    if (!session) return null;
    const { data: members } = await supabaseRequest(
        `members?select=id,signet,display_name,joined_at,last_seen_at,status,is_flagged,is_banned&id=eq.${encodeURIComponent(session.member_id)}&limit=1`
    );
    const member = Array.isArray(members) ? members[0] : null;
    if (!member || member.is_banned || member.status !== "active") return null;
    await supabaseRequest(`member_sessions?id=eq.${encodeURIComponent(session.id)}`, {
        method: "PATCH", headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ last_seen_at: new Date().toISOString() })
    });
    await supabaseRequest(`members?id=eq.${encodeURIComponent(member.id)}`, {
        method: "PATCH", headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ last_seen_at: new Date().toISOString() })
    });
    return member;
}

function validItem(body) {
    const type = cleanString(body?.itemType, 30);
    const key = cleanString(body?.itemKey, 180);
    if (!ITEM_TYPES.has(type) || !key) return null;
    const payload = body?.payload && typeof body.payload === "object" && !Array.isArray(body.payload) ? body.payload : {};
    if (type === "image" || type === "clip") {
        if (!VAULTS.has(payload.vault)) return null;
        const number = Number(payload.imageNumber);
        if (type === "image" && (!Number.isInteger(number) || number < 1 || key !== payload.vault + ":" + number)) return null;
        const filename = cleanString(payload.filename, 300);
        if (type === "clip" && (!filename || filename.includes("/") || filename.includes(String.fromCharCode(92)) || !/\.(mp4|webm|mov)$/i.test(filename) || key !== payload.vault + ":" + filename)) return null;
        return { type, key, payload: type === "image"
            ? { vault: payload.vault, imageNumber: number }
            : { vault: payload.vault, filename } };
    }
    return { type, key, payload: {
        title: cleanString(payload.title, 180),
        excerpt: cleanString(payload.excerpt, 1000),
        source: cleanString(payload.source, 500),
        chapter: cleanString(payload.chapter, 120)
    } };
}

async function recordActivity(memberId, action, item = null, payload = {}) {
    await supabaseRequest("member_activity", {
        method: "POST", headers: { Prefer: "return=minimal" },
        body: JSON.stringify({
            member_id: memberId, action,
            item_type: item?.type || null,
            item_key: item?.key || null,
            payload
        })
    });
}

async function fetchAllRows(path, pageSize = 1000) {
    const rows = [];
    let offset = 0;
    while (true) {
        const { data, response } = await supabaseRequest(path, {
            headers: { "Range-Unit": "items", Range: offset + "-" + (offset + pageSize - 1), Prefer: "count=exact" }
        });
        const page = Array.isArray(data) ? data : [];
        rows.push(...page);
        const range = response.headers.get("content-range") || "";
        const totalText = range.split("/")[1];
        const total = totalText && totalText !== "*" ? Number(totalText) : null;
        if (page.length < pageSize || (Number.isFinite(total) && offset + page.length >= total)) break;
        offset += pageSize;
    }
    return rows;
}
async function loadLibrary(member) {
    const id = encodeURIComponent(member.id);
    const [saved, collections, collectionItems, activity] = await Promise.all([
        fetchAllRows(`member_saved_items?select=id,item_type,item_key,payload,created_at&member_id=eq.${id}&order=created_at.desc`),
        fetchAllRows(`member_collections?select=id,name,description,created_at,updated_at&member_id=eq.${id}&order=created_at.desc`),
        fetchAllRows(`member_collection_items?select=collection_id,saved_item_id,created_at&member_id=eq.${id}&order=created_at.desc`),
        supabaseRequest(`member_activity?select=id,action,item_type,item_key,payload,created_at&member_id=eq.${id}&order=created_at.desc&limit=100`)
    ]);
    return {
        success: true,
        authenticated: true,
        member: {
            signet: member.signet,
            displayName: member.display_name || member.signet,
            joinedAt: member.joined_at,
            lastSeenAt: member.last_seen_at,
            status: member.status
        },
        savedItems: saved || [],
        collections: collections || [],
        collectionItems: collectionItems || [],
        activity: activity.data || []
    };
}

export default async function handler(req, res) {
    try {
        res.setHeader("Cache-Control", "no-store");
        if (!sameOrigin(req)) return json(res, 403, { success: false, error: "Cross-origin request denied." });
        const member = await getMember(req);
        if (!member) return json(res, 401, { success: false, authenticated: false, error: "Bind or restore your signet to access your private Grimoire." });

        if (req.method === "GET") return json(res, 200, await loadLibrary(member));
        if (req.method !== "POST") return methodNotAllowed(res, ["GET", "POST"]);

        const allowed = await consumeRateLimit(`member-library:${member.id}:${getClientIp(req)}`, 60, 90);
        if (!allowed) return json(res, 429, { success: false, error: "Too many Grimoire actions. Try again shortly." });

        const body = req.body || {};
        const action = cleanString(body.action, 40);
        const memberId = encodeURIComponent(member.id);

        if (action === "save") {
            const item = validItem(body);
            if (!item) return json(res, 400, { success: false, error: "Invalid saved-item details." });
            const result = await supabaseRequest("member_saved_items?on_conflict=member_id,item_type,item_key", {
                method: "POST",
                headers: { Prefer: "resolution=merge-duplicates,return=representation" },
                body: JSON.stringify({ member_id: member.id, item_type: item.type, item_key: item.key, payload: item.payload })
            });
            await recordActivity(member.id, "saved", item);
            return json(res, 200, { success: true, item: Array.isArray(result.data) ? result.data[0] : result.data });
        }

        if (action === "unsave") {
            const type = cleanString(body.itemType, 30);
            const key = cleanString(body.itemKey, 180);
            if (!ITEM_TYPES.has(type) || !key) return json(res, 400, { success: false, error: "Invalid saved-item reference." });
            await supabaseRequest(`member_saved_items?member_id=eq.${memberId}&item_type=eq.${encodeURIComponent(type)}&item_key=eq.${encodeURIComponent(key)}`, { method: "DELETE", headers: { Prefer: "return=minimal" } });
            await recordActivity(member.id, "unsaved", { type, key });
            return json(res, 200, { success: true });
        }

        if (action === "create_collection") {
            const name = cleanString(body.name, 60);
            if (!name) return json(res, 400, { success: false, error: "Enter a collection name." });
            const result = await supabaseRequest("member_collections", {
                method: "POST", headers: { Prefer: "return=representation" },
                body: JSON.stringify({ member_id: member.id, name, description: cleanString(body.description, 240) })
            });
            await recordActivity(member.id, "collection_created", null, { name });
            return json(res, 201, { success: true, collection: result.data?.[0] || null });
        }

        if (action === "rename_collection") {
            const id = cleanString(body.collectionId, 50);
            const name = cleanString(body.name, 60);
            if (!/^[0-9a-f-]{36}$/i.test(id) || !name) return json(res, 400, { success: false, error: "Invalid collection details." });
            const result = await supabaseRequest(`member_collections?id=eq.${encodeURIComponent(id)}&member_id=eq.${memberId}`, {
                method: "PATCH", headers: { Prefer: "return=representation" },
                body: JSON.stringify({ name, updated_at: new Date().toISOString() })
            });
            if (!result.data?.length) return json(res, 404, { success: false, error: "Collection not found." });
            await recordActivity(member.id, "collection_renamed", null, { name });
            return json(res, 200, { success: true, collection: result.data[0] });
        }

        if (action === "delete_collection") {
            const id = cleanString(body.collectionId, 50);
            if (!/^[0-9a-f-]{36}$/i.test(id)) return json(res, 400, { success: false, error: "Invalid collection." });
            await supabaseRequest(`member_collections?id=eq.${encodeURIComponent(id)}&member_id=eq.${memberId}`, { method: "DELETE", headers: { Prefer: "return=minimal" } });
            await recordActivity(member.id, "collection_deleted");
            return json(res, 200, { success: true });
        }

        if (action === "add_to_collection" || action === "remove_from_collection") {
            const collectionId = cleanString(body.collectionId, 50);
            const itemId = cleanString(body.savedItemId, 50);
            if (!/^[0-9a-f-]{36}$/i.test(collectionId) || !/^[0-9a-f-]{36}$/i.test(itemId)) return json(res, 400, { success: false, error: "Invalid collection item." });
            const { data: owned } = await supabaseRequest(`member_collections?select=id&id=eq.${encodeURIComponent(collectionId)}&member_id=eq.${memberId}&limit=1`);
            const { data: saved } = await supabaseRequest(`member_saved_items?select=id&id=eq.${encodeURIComponent(itemId)}&member_id=eq.${memberId}&limit=1`);
            if (!owned?.length || !saved?.length) return json(res, 404, { success: false, error: "Collection or saved item not found." });
            if (action === "add_to_collection") {
                await supabaseRequest("member_collection_items?on_conflict=collection_id,saved_item_id", {
                    method: "POST", headers: { Prefer: "resolution=ignore-duplicates,return=minimal" },
                    body: JSON.stringify({ member_id: member.id, collection_id: collectionId, saved_item_id: itemId })
                });
            } else {
                await supabaseRequest(`member_collection_items?member_id=eq.${memberId}&collection_id=eq.${encodeURIComponent(collectionId)}&saved_item_id=eq.${encodeURIComponent(itemId)}`, { method: "DELETE", headers: { Prefer: "return=minimal" } });
            }
            await recordActivity(member.id, action === "add_to_collection" ? "collection_item_added" : "collection_item_removed", null, { collectionId });
            return json(res, 200, { success: true });
        }

        if (action === "record_activity") {
            const event = cleanString(body.event, 40);
            const allowedEvents = new Set(["viewed", "oracle_response", "story_opened"]);
            if (!allowedEvents.has(event)) return json(res, 400, { success: false, error: "Invalid activity event." });
            const item = body.itemType && body.itemKey ? validItem(body) : null;
            if (body.itemType && !item) return json(res, 400, { success: false, error: "Invalid activity reference." });
            await recordActivity(member.id, event, item, { title: cleanString(body.title, 180) });
            return json(res, 200, { success: true });
        }

        return json(res, 400, { success: false, error: "Unknown Grimoire action." });
    } catch (error) {
        console.error("Member library error:", error);
        if (error.status === 409) return json(res, 409, { success: false, error: "That collection name already exists." });
        return json(res, 500, { success: false, error: "Unable to update your Grimoire." });
    }
}
