import fs from "fs";
import path from "path";
import { requireCastlePermission } from "../../_lib/castle-auth.js";
import { supabaseRequest, json, methodNotAllowed, cleanString } from "../../_lib/supabase.js";
import { VAULT_KEYS } from "../../../lib/realm-rules.mjs";

const ALLOWED_VAULTS = new Set(VAULT_KEYS);
const ALLOWED_EFFECTS = new Set(["none", "blood", "ash", "oracle"]);

function cleanHallOfFame(value) {
    if (!Array.isArray(value)) return null;
    const seen = new Set();
    const result = [];
    for (const item of value) {
        const vault = cleanString(item?.vault, 40);
        const imageNumber = Number(item?.imageNumber);
        if (!ALLOWED_VAULTS.has(vault) || !Number.isInteger(imageNumber) || imageNumber < 1) return null;
        if (!fs.existsSync(path.join(process.cwd(), "gallery", vault, imageNumber + ".jpg"))) return null;
        const key = vault + ":" + imageNumber;
        if (seen.has(key)) continue;
        seen.add(key);
        result.push({ vault, imageNumber });
    }
    return result;
}

function cleanPortalClips(value) {
    if (!Array.isArray(value)) return null;
    const seen = new Set();
    const result = [];
    for (const item of value) {
        const vault = cleanString(item?.vault, 40);
        const filename = cleanString(item?.filename, 300);
        if (!ALLOWED_VAULTS.has(vault) || !filename || /[\\/]/.test(filename) || !/\.(mp4|webm|mov)$/i.test(filename)) return null;
        if (!fs.existsSync(path.join(process.cwd(), "gallery", vault, "Clips", filename))) return null;
        const key = vault + ":" + filename;
        if (seen.has(key)) continue;
        seen.add(key);
        result.push({ vault, filename });
    }
    return result;
}

function cleanFeaturedCollections(value) {
    if (!Array.isArray(value)) return null;
    const seen = new Set();
    const result = [];
    for (const collection of value) {
        const title = cleanString(collection?.title, 80);
        const description = cleanString(collection?.description, 240);
        if (!title || !Array.isArray(collection?.items)) return null;
        const items = [];
        const itemKeys = new Set();
        for (const item of collection.items) {
            const vault = cleanString(item?.vault, 40);
            const type = cleanString(item?.type, 20);
            if (!ALLOWED_VAULTS.has(vault)) return null;
            if (type === "image") {
                const imageNumber = Number(item.imageNumber);
                if (!Number.isInteger(imageNumber) || imageNumber < 1 || !fs.existsSync(path.join(process.cwd(), "gallery", vault, imageNumber + ".jpg"))) return null;
                const key = vault + ":image:" + imageNumber;
                if (!itemKeys.has(key)) { itemKeys.add(key); items.push({ type, vault, imageNumber }); }
            } else if (type === "clip") {
                const filename = cleanString(item.filename, 300);
                const validExtension = [".mp4", ".webm", ".mov"].some(extension => filename.toLowerCase().endsWith(extension));
                if (!filename || filename.includes("/") || filename.includes(String.fromCharCode(92)) || !validExtension || !fs.existsSync(path.join(process.cwd(), "gallery", vault, "Clips", filename))) return null;
                const key = vault + ":clip:" + filename;
                if (!itemKeys.has(key)) { itemKeys.add(key); items.push({ type, vault, filename }); }
            } else return null;
        }
        if (!items.length) return null;
        const key = title.toLowerCase();
        if (seen.has(key)) return null;
        seen.add(key);
        result.push({ title, description, items });
    }
    return result;
}
export default async function handler(req, res) {
    try {
        if (req.method === "GET") {
            const scope = new URL(req.url || "/", `https://${req.headers.host || "localhost"}`).searchParams.get("scope") || "gallery";
            const permission = scope === "gallery" ? "ADMIN_GALLERY" : scope === "system" ? "ADMIN_SYSTEM" : null;
            if (!permission) return json(res, 400, { success: false, error: "Unknown configuration scope." });
            const admin = await requireCastlePermission(req, res, permission);
            if (!admin) return;
            const fields = scope === "gallery"
                ? "hall_of_fame,gallery_portal_clips,featured_collections,updated_at"
                : "special_effects,time_cycle_enabled,updated_at";
            const { data } = await supabaseRequest("realm_config?select=" + fields + "&id=eq.1", { method: "GET" });
            return json(res, 200, { success: true, config: data?.[0] || null });
        }

        if (req.method !== "POST" && req.method !== "PATCH") {
            return methodNotAllowed(res, ["GET", "POST", "PATCH"]);
        }

        const body = req.body || {};
        const galleryKeys = ["hallOfFame", "galleryPortalClips", "featuredCollections"];
        const systemKeys = ["specialEffects", "timeCycleEnabled"];
        const needsGallery = galleryKeys.some(key => body[key] !== undefined);
        const needsSystem = systemKeys.some(key => body[key] !== undefined);
        if (!needsGallery && !needsSystem) return json(res, 400, { success: false, error: "No configuration changes supplied." });
        if (needsGallery && !await requireCastlePermission(req, res, "ADMIN_GALLERY")) return;
        if (needsSystem && !await requireCastlePermission(req, res, "ADMIN_SYSTEM")) return;

        const patch = {};

        if (body.hallOfFame !== undefined) {
            const selection = cleanHallOfFame(body.hallOfFame);
            if (!selection) return json(res, 400, { success: false, error: "Invalid Hall of Fame selection." });
            patch.hall_of_fame = selection;
        }

        if (body.galleryPortalClips !== undefined) {
            const selection = cleanPortalClips(body.galleryPortalClips);
            if (!selection) return json(res, 400, { success: false, error: "Invalid gallery portal clip selection." });
            patch.gallery_portal_clips = selection;
        }

        if (body.featuredCollections !== undefined) {
            const collections = cleanFeaturedCollections(body.featuredCollections);
            if (!collections) return json(res, 400, { success: false, error: "Invalid featured collections." });
            patch.featured_collections = collections;
        }
        if (body.specialEffects !== undefined) {
            if (!body.specialEffects || typeof body.specialEffects !== "object" || Array.isArray(body.specialEffects)) {
                return json(res, 400, { success: false, error: "Invalid special effects." });
            }
            const effect = cleanString(body.specialEffects.active, 30) || "none";
            if (!ALLOWED_EFFECTS.has(effect)) return json(res, 400, { success: false, error: "Invalid special effect." });
            patch.special_effects = { active: effect };
        }

        if (body.timeCycleEnabled !== undefined) {
            if (typeof body.timeCycleEnabled !== "boolean") {
                return json(res, 400, { success: false, error: "timeCycleEnabled must be a boolean." });
            }
            patch.time_cycle_enabled = body.timeCycleEnabled;
        }

        if (!Object.keys(patch).length) return json(res, 400, { success: false, error: "No configuration changes supplied." });

        patch.updated_at = new Date().toISOString();

        const { data } = await supabaseRequest("realm_config?id=eq.1", {
            method: "PATCH",
            headers: { Prefer: "return=representation" },
            body: JSON.stringify(patch)
        });

        return json(res, 200, { success: true, config: data?.[0] || null });
    } catch (error) {
        console.error("Admin config error:", error);
        return json(res, 500, { success: false, error: "Unable to update realm configuration." });
    }
}
