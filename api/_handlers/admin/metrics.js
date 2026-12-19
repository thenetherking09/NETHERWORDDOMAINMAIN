import fs from "fs";
import path from "path";
import { requireCastlePermission } from "../../_lib/castle-auth.js";
import { supabaseRequest, json, methodNotAllowed } from "../../_lib/supabase.js";

function readArchiveManifest() {
    try {
        return JSON.parse(
            fs.readFileSync(path.join(process.cwd(), "gallery", "archive-stats.json"), "utf8")
        );
    } catch {
        return { vaults: {} };
    }
}

function mergeVaultMetrics(manifest, rows) {
    const dbRows = Array.isArray(rows) ? rows : [];
    const staticVaults = manifest?.vaults || {};
    const names = new Set([...Object.keys(staticVaults), ...dbRows.map(row => row.vault)]);

    return [...names]
        .filter(Boolean)
        .sort()
        .map(vault => {
            const db = dbRows.find(row => row.vault === vault) || {};
            const stat = staticVaults[vault] || {};
            return {
                ...db,
                vault,
                image_count: Number(stat.images ?? db.image_count ?? 0),
                clip_count: Number(stat.clips ?? db.clip_count ?? 0),
                views: Number(db.views || 0),
                clicks: Number(db.clicks || 0)
            };
        });
}

export default async function handler(req, res) {
    const admin = await requireCastlePermission(req, res, "ADMIN_STATISTICS");
    if (!admin) return;
    if (req.method !== "GET") return methodNotAllowed(res, ["GET"]);

    try {
        const [metrics, events, visitors] = await Promise.all([
            supabaseRequest("vault_metrics?select=*&order=vault.asc", { method: "GET" }),
            supabaseRequest("vault_events?select=id,vault,event_type,image_number,clip_range,created_at&order=created_at.desc&limit=50", { method: "GET" }),
            supabaseRequest("visitor_metrics?select=id,first_seen,last_seen,visit_count&order=last_seen.desc&limit=50", { method: "GET" })
        ]);

        return json(res, 200, {
            success: true,
            vaults: mergeVaultMetrics(readArchiveManifest(), metrics.data),
            recentEvents: events.data || [],
            recentVisitors: visitors.data || []
        }, { "Cache-Control": "no-store" });
    } catch (error) {
        console.error("Admin metrics error:", error);
        return json(res, 500, { success: false, error: "Admin metrics unavailable." });
    }
}
