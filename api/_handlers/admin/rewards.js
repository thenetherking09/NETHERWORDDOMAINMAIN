import fs from "node:fs";
import path from "node:path";
import { requireAdmin } from "../../_lib/admin-auth.js";
import { supabaseRequest, json, methodNotAllowed, cleanString, createSignedStorageUrl } from "../../_lib/supabase.js";

const RARITIES = new Set(["common", "uncommon", "rare", "epic", "legendary"]);

function resolveSafeLocalGalleryFile(mediaPath) {
  const galleryRoot = path.resolve(process.cwd(), "gallery");
  const normalized = String(mediaPath || "").replace(/^\/+/, "");
  const resolved = path.resolve(galleryRoot, normalized);
  if (!resolved.startsWith(galleryRoot + path.sep)) return null;
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) return null;
  return resolved;
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  try {
    const admin = await requireAdmin(req, res);
    if (!admin) return;
    if (req.method === "GET") {
      const result = await supabaseRequest(
        "gallery_reward_pool?select=id,title,rarity,media_bucket,media_path,duration_seconds,tribute_cost,active,weight,created_at&order=created_at.desc"
      );
      return json(res, 200, { success: true, rewards: result.data || [] });
    }
    if (req.method !== "POST") return methodNotAllowed(res, ["GET", "POST"]);
    const b = req.body || {};
    const id = cleanString(b.id, 64);
    const title = cleanString(b.title, 100);
    const rarity = cleanString(b.rarity, 20).toLowerCase();
    const bucket = cleanString(b.mediaBucket, 63);
    const mediaPath = cleanString(b.mediaPath, 500);
    const duration = Number(b.durationSeconds);
    const cost = Number(b.tributeCost);
    const weight = Number(b.weight || 1);

    if (
      !title || !RARITIES.has(rarity) || !bucket || !mediaPath || mediaPath.includes("..") ||
      !/^[a-z0-9][a-z0-9_-]{1,62}$/i.test(bucket) || !/\.(mp4|webm|mov)$/i.test(mediaPath) ||
      !Number.isFinite(duration) || duration < 0 || duration >= 30 ||
      !Number.isSafeInteger(cost) || cost < 1 || cost > 1000000 ||
      !Number.isSafeInteger(weight) || weight < 1 || weight > 10000
    ) {
      return json(res, 400, {
        success: false,
        error: "Provide a valid title, rarity, bucket ('local' or storage bucket), path, duration under 30s, cost and weight."
      });
    }

    if (bucket === "local") {
      const localFile = resolveSafeLocalGalleryFile(mediaPath);
      if (!localFile) {
        return json(res, 400, { success: false, error: "Local clip path not found under /gallery/." });
      }
    } else {
      const verificationUrl = await createSignedStorageUrl(bucket, mediaPath, 30);
      const mediaCheck = await fetch(verificationUrl, { method: "HEAD" });
      const contentType = String(mediaCheck.headers.get("content-type") || "").toLowerCase();
      if (!mediaCheck.ok || !contentType.startsWith("video/")) {
        return json(res, 400, { success: false, error: "The selected Storage object could not be verified as a video." });
      }
    }

    const body = {
      title,
      rarity,
      media_bucket: bucket,
      media_path: mediaPath,
      duration_seconds: duration,
      tribute_cost: cost,
      weight,
      active: b.active !== false
    };
    const result = await supabaseRequest(id ? "gallery_reward_pool?id=eq." + encodeURIComponent(id) : "gallery_reward_pool", {
      method: id ? "PATCH" : "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify(body)
    });
    return json(res, id ? 200 : 201, { success: true, reward: Array.isArray(result.data) ? result.data[0] : result.data });
  } catch (error) {
    console.error("Gallery reward pool admin:", error);
    return json(res, 500, { success: false, error: "The Gallery Card reward pool could not be updated." });
  }
}
