import { supabaseRequest, json, methodNotAllowed, cleanString } from "../_lib/supabase.js";
import { loadWorldIdentity } from "../_lib/identity.js";
import {
  VISITOR_CHAMBER_THEMES,
  SPECIAL_CHAMBERS,
  validateVisitorChamberChoice
} from "../../lib/realm-rules.mjs";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Vary", "Cookie");

  if (req.method === "GET") {
    try {
      const identity = await loadWorldIdentity(req);
      if (!identity) {
        return json(res, 200, {
          success: true,
          authenticated: false,
          identity: null,
          visitorChambers: VISITOR_CHAMBER_THEMES,
          specialChambers: SPECIAL_CHAMBERS
        });
      }
      return json(res, 200, {
        success: true,
        authenticated: true,
        identity,
        visitorChambers: VISITOR_CHAMBER_THEMES,
        specialChambers: SPECIAL_CHAMBERS
      });
    } catch (error) {
      console.error("World identity error:", error);
      return json(res, 503, { success: false, error: "The Royal Registry is temporarily unavailable." });
    }
  }

  if (req.method === "POST") {
    try {
      const identity = await loadWorldIdentity(req);
      if (!identity) {
        return json(res, 401, { success: false, error: "Bind your soul before claiming a Chamber of Souls." });
      }
      const requestedChamber = cleanString(req.body?.chamber, 60);
      const validation = validateVisitorChamberChoice({
        chamber: requestedChamber,
        rank: identity.rank,
        permissions: identity.permissions
      });
      if (!validation.valid) {
        return json(res, validation.status, { success: false, error: validation.error });
      }

      await supabaseRequest("rpc/castle_update_own_chamber", {
        method: "POST",
        body: JSON.stringify({
          p_member_id: identity.id,
          p_chamber_name: validation.chamber
        })
      });

      const updated = await loadWorldIdentity(req);
      return json(res, 200, {
        success: true,
        chamber: validation.chamber,
        identity: updated
      });
    } catch (error) {
      console.error("Update chamber error:", error);
      return json(res, 500, { success: false, error: "Your Chamber of Souls could not be reshaped." });
    }
  }

  return methodNotAllowed(res, ["GET", "POST"]);
}
