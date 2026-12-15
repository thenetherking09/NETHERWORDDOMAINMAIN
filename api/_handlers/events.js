import { supabaseRequest, json, methodNotAllowed, cleanString, consumeRateLimit, getClientIp } from "../_lib/supabase.js";
import { VAULT_KEYS } from "../../lib/realm-rules.mjs";

const VAULTS = new Set(VAULT_KEYS);
const EVENTS = new Set([
    "visit",
    "vault_view",
    "vault_click",
    "image_view",
    "clip_play",
    "gallery_open",
    "gallery_click",
    "oracle_lookup",
    "soul_bound",
    "contact_submit",
    "identify_self"
]);

function validVisitorKey(value) {
    const key = cleanString(value, 100);
    return /^[A-Za-z0-9_-]{8,100}$/.test(key) ? key : "";
}

export default async function handler(req, res) {
    if (req.method !== "POST") return methodNotAllowed(res, ["POST"]);

    try {
        const allowed = await consumeRateLimit(`events:${getClientIp(req)}`, 60, 120);
        if (!allowed) return json(res, 429, { success: false, error: "Too many realm events. Please try again shortly." }, { "Retry-After": "120" });

        const body = req.body || {};
        const eventType = cleanString(body.eventType, 40);
        const vault = cleanString(body.vault, 40);
        const visitorKey = validVisitorKey(body.visitorKey);
        const imageNumber = Number.isInteger(body.imageNumber) && body.imageNumber > 0 ? body.imageNumber : null;
        const clipRange = cleanString(body.clipRange, 80);

        if (!EVENTS.has(eventType)) return json(res, 400, { success: false, error: "Invalid event." });
        if (vault && !VAULTS.has(vault)) return json(res, 400, { success: false, error: "Invalid vault." });

        const payload = {
            p_vault: vault || null,
            p_event_type: eventType,
            p_image_number: imageNumber,
            p_clip_range: clipRange || null,
            p_visitor_key: visitorKey || null
        };

        await supabaseRequest("rpc/record_realm_event", {
            method: "POST",
            body: JSON.stringify(payload)
        });

        return json(res, 200, { success: true });
    } catch (error) {
        console.error("Event error:", error);
        return json(res, 500, { success: false, error: "Unable to record event." });
    }
}
