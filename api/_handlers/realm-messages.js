import { supabaseRequest, json, methodNotAllowed, cleanString, consumeRateLimit, getClientIp } from "../_lib/supabase.js";
import { loadWorldIdentity } from "../_lib/identity.js";
import { hasMinimumRank } from "../../lib/realm-rules.mjs";

function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try { return new URL(origin).host === req.headers.host; } catch { return false; }
}

function getVisitorKey(req, body) {
  return cleanString(body?.visitorKey || req.headers["x-nether-visitor"], 120);
}

function canAccessCouncil(identity) {
  if (!identity) return false;
  return hasMinimumRank(identity.rank, "Baron") || (identity.permissions || []).includes("community.council");
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (!sameOrigin(req)) return json(res, 403, { success: false, error: "Cross-origin request denied." });

  let identity = null;
  try { identity = await loadWorldIdentity(req); } catch {}
  const councilAllowed = canAccessCouncil(identity);

  if (req.method === "GET") {
    const channel = cleanString(req.query?.channel || "public", 20).toLowerCase();
    if (channel === "council" && !councilAllowed) {
      return json(res, 403, {
        success: false,
        error: "The Council Hall answers only Baron rank and higher (or Council-licensed souls).",
        councilAllowed: false
      });
    }

    const result = await supabaseRequest(
      "realm_messages?select=id,visitor_key,display_name,rank,chamber,title,channel,message,created_at&status=eq.published&order=created_at.desc&limit=60"
    );
    if (!result.response.ok) return json(res, 503, { success: false, error: "Message archive unavailable." });

    const allRows = (result.data || []).map(row => ({
      id: row.id,
      display_name: row.display_name,
      rank: row.rank || "Commoner",
      chamber: row.chamber || "Unchosen Chamber",
      title: row.title || "",
      channel: row.channel || (row.visitor_key === "royal-herald" ? "decrees" : "public"),
      message: row.message,
      created_at: row.created_at
    }));

    const filtered = allRows.filter(row => {
      if (row.channel === "council" && !councilAllowed) return false;
      if (channel === "all") return true;
      return row.channel === channel;
    }).slice(0, 30);

    return json(res, 200, {
      success: true,
      channel,
      councilAllowed,
      messages: filtered
    });
  }

  if (req.method !== "POST") return methodNotAllowed(res, ["GET", "POST"]);

  const body = req.body || {};
  const visitorKey = getVisitorKey(req, body) || (identity ? `member:${identity.id}` : "");
  if (!visitorKey) return json(res, 400, { success: false, error: "Visitor key required." });
  if (!await consumeRateLimit("realm-message:" + visitorKey + ":" + getClientIp(req), 60, 8)) {
    return json(res, 429, { success: false, error: "The realm will not accept another whisper yet." });
  }

  const channel = cleanString(body.channel || "public", 20).toLowerCase();
  if (!["public", "council"].includes(channel)) {
    return json(res, 400, { success: false, error: "Select public or council channel." });
  }
  if (channel === "council" && !councilAllowed) {
    return json(res, 403, { success: false, error: "Only Baron rank or higher may speak inside the Council Hall." });
  }

  const message = cleanString(body.message, 500);
  if (message.length < 3) return json(res, 400, { success: false, error: "Whisper is too short." });

  const displayName = identity
    ? (identity.displayName || identity.signet)
    : (cleanString(body.displayName || "Anonymous Soul", 80) || "Anonymous Soul");

  const payload = {
    visitor_key: visitorKey,
    display_name: displayName,
    message,
    status: identity ? "published" : "pending"
  };

  // Optional rich columns supported in in-memory & extended schemas
  if (!process.env.SUPABASE_URL) {
    payload.rank = identity?.rank || "Commoner";
    payload.chamber = identity?.chamber || "Unchosen Chamber";
    payload.title = identity?.title || "";
    payload.channel = channel;
  }

  const result = await supabaseRequest("realm_messages", {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify(payload)
  });
  if (!result.response.ok) return json(res, 503, { success: false, error: "Whisper could not be recorded." });

  return json(res, 201, {
    success: true,
    published: Boolean(identity),
    message: Array.isArray(result.data) ? result.data[0] : result.data
  });
}