import { json, methodNotAllowed } from "../_lib/supabase.js";

/**
 * The former outdoor RPG API is intentionally retired.
 * Historical rows remain untouched for archival purposes; no new quests,
 * combat, loot, trading, hunting, or Soul Tribute actions are accepted.
 */
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Deprecation", "true");
  res.setHeader("Sunset", "Wed, 30 Dec 2026 00:00:00 GMT");

  if (req.method !== "GET" && req.method !== "POST") {
    return methodNotAllowed(res, ["GET", "POST"]);
  }

  return json(res, 410, {
    success: false,
    retired: true,
    error: "Outdoor realm gameplay has been retired. Netherworld Castle is the complete world."
  });
}
