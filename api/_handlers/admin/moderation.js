import { requireCastlePermission } from "../../_lib/castle-auth.js";
import { supabaseRequest, json, methodNotAllowed, cleanString } from "../../_lib/supabase.js";

const ACTIONS = new Set(["flag", "unflag", "ban", "unban", "activate", "deactivate", "effect", "note"]);

export default async function handler(req, res) {
    const admin = await requireCastlePermission(req, res, "ADMIN_MODERATION");
    if (!admin) return;

    try {
        if (req.method === "GET") {
            const { data } = await supabaseRequest("members?select=id,display_name,status,joined_at,last_seen_at,effects,is_flagged,is_banned,notes&order=last_seen_at.desc.nullslast,joined_at.desc", { method: "GET" });
            return json(res, 200, { success: true, members: data || [] });
        }

        if (req.method !== "PATCH" && req.method !== "POST") return methodNotAllowed(res, ["GET", "POST", "PATCH"]);

        const memberId = cleanString(req.body?.memberId, 80);
        const action = cleanString(req.body?.action, 30).toLowerCase();
        const reason = cleanString(req.body?.reason, 1000);

        if (!/^[0-9a-f-]{36}$/i.test(memberId)) return json(res, 400, { success: false, error: "Invalid member." });
        if (!ACTIONS.has(action)) return json(res, 400, { success: false, error: "Invalid moderation action." });

        let effects = null;
        if (action === "effect") {
            if (!req.body?.effects || typeof req.body.effects !== "object" || Array.isArray(req.body.effects)) {
                return json(res, 400, { success: false, error: "Invalid member effects." });
            }
            effects = req.body.effects;
        }

        const { data } = await supabaseRequest("rpc/moderate_member", {
            method: "POST",
            body: JSON.stringify({
                p_member_id: memberId,
                p_action: action,
                p_reason: reason || null,
                p_effects: effects
            })
        });

        const member = Array.isArray(data) ? data[0] : data;
        if (!member) return json(res, 404, { success: false, error: "Member not found." });

        return json(res, 200, { success: true, member });
    } catch (error) {
        console.error("Moderation error:", error);
        return json(res, 500, { success: false, error: "Moderation action failed." });
    }
}
