import { supabaseRequest, json, methodNotAllowed, cleanString, consumeRateLimit, getClientIp } from "../_lib/supabase.js";
import { loadWorldIdentity } from "../_lib/identity.js";
import { getRankIndex, hasRequiredAccessPermission } from "../../lib/realm-rules.mjs";

const LOCATIONS = new Set([
  "castle_gate","grand_hall","oracle_walkway","envoy_walkway",
  "community_hall","gallery_wing","chamber_of_souls","imperial_sanctum"
]);
const ACTIONS = new Set(["talk","help","navigate"]);

function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try { return new URL(origin).host === req.headers.host; } catch { return false; }
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (!sameOrigin(req)) return json(res, 403, { success:false, error:"Cross-origin request denied." });
  if (req.method !== "GET" && req.method !== "POST") return methodNotAllowed(res, ["GET","POST"]);

  const identity = await loadWorldIdentity(req).catch(() => null);
  if (!identity) return json(res, 401, { success:false, error:"Bind your Signet before speaking with castle staff." });

  if (req.method === "GET") {
    try {
      const result = await supabaseRequest(
        "world_npcs?select=id,location,name,description,faction,personality,available_actions,rank_requirement,required_permission,metadata&active=eq.true&order=location.asc,name.asc"
      );
      const rank = getRankIndex(identity.rank);
      const seenStaff = new Set();
      const npcs = (result.data || []).filter(npc => {
        if (!LOCATIONS.has(npc.location)) return false;
        if (npc.rank_requirement && rank < getRankIndex(npc.rank_requirement)) return false;
        if (npc.required_permission && !hasRequiredAccessPermission(identity, npc.required_permission)) return false;
        const role = String(npc.metadata?.role || npc.name || "castle_staff");
        const key = [npc.location, role, npc.name].join(":").toLowerCase();
        if (seenStaff.has(key)) return false;
        seenStaff.add(key);
        return true;
      }).map(npc => ({
        ...npc,
        metadata:Object.fromEntries(
          Object.entries(npc.metadata || {}).filter(([key]) => !["legacy_name","permission"].includes(key))
        ),
        available_actions: (Array.isArray(npc.available_actions) ? npc.available_actions : ["talk"])
          .filter(action => ACTIONS.has(action))
      }));
      return json(res, 200, { success:true, identity, npcs });
    } catch (error) {
      console.error("Castle staff registry:", error);
      return json(res, 503, { success:false, error:"The castle household registry is temporarily unavailable." });
    }
  }

  if (!await consumeRateLimit("castle-staff:" + identity.id + ":" + getClientIp(req), 45, 30)) {
    return json(res, 429, { success:false, error:"Please allow the household a moment before requesting further assistance." }, { "Retry-After":"60" });
  }

  const body = req.body || {};
  const action = cleanString(body.action, 30);
  const location = cleanString(body.location, 40);
  const interaction = cleanString(body.interaction, 30);
  const npcId = cleanString(body.npcId, 64);
  if (action !== "interact" || !LOCATIONS.has(location) || !ACTIONS.has(interaction) || !/^[0-9a-f-]{36}$/i.test(npcId)) {
    return json(res, 400, { success:false, error:"That castle staff request is not valid." });
  }

  try {
    const staffRows=await supabaseRequest("world_npcs?select=id,location,rank_requirement,required_permission,active&id=eq."+encodeURIComponent(npcId)+"&location=eq."+encodeURIComponent(location)+"&active=eq.true&limit=1");
    const staff=staffRows.data?.[0];
    if (!staff) return json(res,404,{success:false,error:"Castle staff member not found."});
    if (staff.rank_requirement && getRankIndex(identity.rank)<getRankIndex(staff.rank_requirement)) {
      return json(res,403,{success:false,error:"Your noble rank does not meet this staff member's chamber requirement."});
    }
    if (staff.required_permission && !identity.permissions.includes(staff.required_permission)) {
      return json(res,403,{success:false,error:"Your Signet does not carry the permission required for this chamber."});
    }
    const result = await supabaseRequest("rpc/resolve_castle_staff_interaction", {
      method:"POST",
      body:JSON.stringify({
        p_member_id:identity.id,
        p_location:location,
        p_npc_id:npcId,
        p_interaction:interaction
      })
    });
    return json(res, 200, { success:true, result:result.data });
  } catch (error) {
    const message = String(error.message || "");
    if (/permission|rank|restricted|forbidden/i.test(message)) return json(res, 403, { success:false, error:"Your current Signet permissions do not allow access to that chamber." });
    if (/not found|invalid|only conversation/i.test(message)) return json(res, 400, { success:false, error:"The staff member cannot complete that request." });
    console.error("Castle staff interaction:", error);
    return json(res, 503, { success:false, error:"The castle staff registry could not complete the request." });
  }
}
