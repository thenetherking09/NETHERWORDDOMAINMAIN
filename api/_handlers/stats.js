import fs from "fs";
import path from "path";
import { supabaseRequest, json, methodNotAllowed } from "../_lib/supabase.js";
import { GALLERY_VAULTS } from "../../lib/realm-rules.mjs";

function readArchiveManifest() {
    try {
        const file = path.join(process.cwd(), "gallery", "archive-stats.json");
        return JSON.parse(fs.readFileSync(file, "utf8"));
    } catch {
        return { totals: { images: 0, clips: 0 }, vaults: {} };
    }
}

function mergeVaultStats(staticManifest, rows) {
    const dbRows = Array.isArray(rows) ? rows : [];
    const staticVaults = staticManifest?.vaults || {};
    const orderedKeys = [...new Set([...GALLERY_VAULTS.map(v => v.key), ...Object.keys(staticVaults), ...dbRows.map(row => row.vault)])].filter(Boolean);

    return orderedKeys.map(vault => {
        const meta = GALLERY_VAULTS.find(v => v.key === vault) || null;
        const db = dbRows.find(row => row.vault === vault) || {};
        const stat = staticVaults[vault] || {};
        return {
            vault,
            label: meta?.label || vault.toUpperCase(),
            color: meta?.color || "#8a0303",
            accent: meta?.accent || "#d4af37",
            tagline: meta?.tagline || "",
            image_count: Number(stat.images ?? db.image_count ?? 0),
            clip_count: Number(stat.clips ?? db.clip_count ?? 0),
            views: Number(db.views || 0),
            clicks: Number(db.clicks || 0)
        };
    });
}

export default async function handler(req, res) {
    if (req.method !== "GET") return methodNotAllowed(res, ["GET"]);

    try {
        const staticManifest = readArchiveManifest();
        const metricsPromise = supabaseRequest(
            "vault_metrics?select=vault,image_count,clip_count,views,clicks&order=vault.asc",
            { method: "GET" }
        );
        const visitorsPromise = supabaseRequest("visitor_metrics?select=id&limit=1", {
            method: "GET",
            headers: { Prefer: "count=exact" }
        });

        const [{ data: metrics }, visitorsResult] = await Promise.all([metricsPromise, visitorsPromise]);
        const range = visitorsResult.response.headers.get("content-range") || "";
        const visitorMatch = range.match(/\/(\d+)$/);
        const visitors = visitorMatch ? Number(visitorMatch[1]) : 0;
        const vaults = mergeVaultStats(staticManifest, metrics);

        return json(res, 200, {
            images: vaults.reduce((sum, row) => sum + row.image_count, 0),
            clips: vaults.reduce((sum, row) => sum + row.clip_count, 0),
            visitors,
            vaults
        }, { "Cache-Control": "no-store" });
    } catch (error) {
        console.error("Stats error:", error);
        return json(res, 500, { success: false, error: "Realm statistics unavailable." });
    }
}
