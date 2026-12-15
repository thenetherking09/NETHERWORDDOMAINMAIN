import fs from "node:fs";
import path from "node:path";
import { supabaseRequest, json, methodNotAllowed, cleanString, createSignedStorageUrl, consumeRateLimit, getClientIp } from "../_lib/supabase.js";
import { loadWorldIdentity } from "../_lib/identity.js";

function buildLocalGalleryUrl(mediaPath) {
  const galleryRoot = path.resolve(process.cwd(), "gallery");
  const normalized = String(mediaPath || "").replace(/^\/+/, "");
  const resolved = path.resolve(galleryRoot, normalized);
  if (!resolved.startsWith(galleryRoot + path.sep)) return null;
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) return null;
  const encodedSegments = normalized.split("/").map(seg => encodeURIComponent(seg)).join("/");
  return `/gallery/${encodedSegments}`;
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET") return methodNotAllowed(res, ["GET"]);
  try {
    const identity = await loadWorldIdentity(req);
    if (!identity) return json(res, 401, { success: false, error: "Bind your soul to claim this gallery card." });
    if (!await consumeRateLimit("gallery-card-download:" + identity.id + ":" + getClientIp(req), 60, 10)) {
      return json(res, 429, { success: false, error: "Too many Gallery Card downloads. Wait before opening another seal." }, { "Retry-After": "60" });
    }
    const cardId = cleanString(req.query?.id, 64);
    if (!/^[0-9a-f-]{36}$/i.test(cardId)) return json(res, 400, { success: false, error: "Invalid gallery card." });

    const result = await supabaseRequest(
      "member_gallery_cards?select=id,title,media_bucket,media_path,duration_seconds,active&id=eq." +
      encodeURIComponent(cardId) + "&member_id=eq." + encodeURIComponent(identity.id) + "&active=eq.true&limit=1"
    );
    const card = Array.isArray(result.data) ? result.data[0] : null;
    if (!card) return json(res, 404, { success: false, error: "This card is not bound to your Grimoire." });
    const duration = Number(card.duration_seconds);
    if (!Number.isFinite(duration) || duration < 0 || duration >= 30) {
      return json(res, 403, { success: false, error: "This relic does not qualify for the under-30-second card archive." });
    }

    const extension = "." + String(card.media_path).split(".").pop().toLowerCase();
    const filename = String(card.title || "netherworld-shrine-card")
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 60) + extension;

    if (card.media_bucket === "local") {
      const localUrl = buildLocalGalleryUrl(card.media_path);
      if (!localUrl) return json(res, 404, { success: false, error: "The sealed local video file is no longer present." });
      return json(res, 200, { success: true, url: localUrl, filename, expiresIn: 300, durationSeconds: duration });
    }

    const signedUrl = await createSignedStorageUrl(card.media_bucket, card.media_path, 90);
    const downloadUrl = new URL(signedUrl);
    downloadUrl.searchParams.set("download", filename);
    return json(res, 200, { success: true, url: downloadUrl.toString(), filename, expiresIn: 90, durationSeconds: duration });
  } catch (error) {
    console.error("Gallery card download:", error);
    return json(res, 503, { success: false, error: "The Gallery Card could not be opened securely." });
  }
}
