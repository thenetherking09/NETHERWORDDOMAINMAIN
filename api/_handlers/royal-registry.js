import { supabaseRequest, json, methodNotAllowed } from "../_lib/supabase.js";
import { buildRoyalRegistry } from "../../lib/castle-registry.mjs";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET") return methodNotAllowed(res, ["GET"]);

  try {
    const requestedLimit = Number.parseInt(req.query?.limit || "1000", 10);
    const limit = Number.isInteger(requestedLimit) ? Math.min(Math.max(requestedLimit, 1), 1000) : 1000;

    const [members, profiles] = await Promise.all([
      supabaseRequest("members?select=id,signet,display_name,status,is_banned,joined_at&status=eq.active&is_banned=eq.false&order=joined_at.asc&limit=1000"),
      supabaseRequest("member_world_profiles?select=member_id,rank,chamber,title,title_code,title_gender,floor_number&limit=1000")
    ]);

    return json(res, 200, {
      success: true,
      registry: buildRoyalRegistry(members.data || [], profiles.data || [], { limit }),
      hierarchy: ["Emperor", "King", "Duke", "Marquis", "Count", "Viscount", "Baron", "Commoner"]
    });
  } catch (error) {
    console.error("Royal Registry error:", error);
    return json(res, 503, { success: false, error: "The Royal Registry is temporarily unavailable." });
  }
}
