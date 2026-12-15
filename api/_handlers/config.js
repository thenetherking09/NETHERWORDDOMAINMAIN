import { supabaseRequest, json, methodNotAllowed } from "../_lib/supabase.js";

export default async function handler(req, res) {
    if (req.method !== "GET") return methodNotAllowed(res, ["GET"]);

    try {
        const { data } = await supabaseRequest(
            "realm_config?select=special_effects,time_cycle_enabled,hall_of_fame,gallery_portal_clips,featured_collections&id=eq.1&limit=1",
            { method: "GET" }
        );

        const row = Array.isArray(data) ? data[0] : null;
        return json(res, 200, {
            success: true,
            specialEffects: row?.special_effects || { active: "none" },
            timeCycleEnabled: row?.time_cycle_enabled !== false,
            hallOfFame: Array.isArray(row?.hall_of_fame) ? row.hall_of_fame : [],
            galleryPortalClips: Array.isArray(row?.gallery_portal_clips) ? row.gallery_portal_clips : [],
            featuredCollections: Array.isArray(row?.featured_collections) ? row.featured_collections : []
        }, { "Cache-Control": "no-store" });
    } catch (error) {
        console.error("Public config error:", error);
        return json(res, 500, { success: false, error: "Realm configuration unavailable." });
    }
}
