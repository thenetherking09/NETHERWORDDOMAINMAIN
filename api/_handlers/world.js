import { supabaseRequest, json, methodNotAllowed, cleanString, consumeRateLimit, getClientIp } from "../_lib/supabase.js";
import { loadWorldIdentity } from "../_lib/identity.js";
import { RANKS, computeNpcDisposition } from "../../lib/realm-rules.mjs";

const LOCATIONS = new Set(["village", "forest", "shrine"]);
const ACTIONS = new Set(["talk", "trade", "quest", "loot", "attack", "help", "investigate"]);
function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try { return new URL(origin).host === req.headers.host; } catch { return false; }
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (!sameOrigin(req)) return json(res, 403, { success: false, error: "Cross-origin request denied." });
  const identity = await loadWorldIdentity(req).catch(() => null);
  if (!identity) return json(res, 401, { success: false, error: "Bind your soul before interacting with the living realm." });

  if (req.method === "GET") {
    try {
      const [npcResult, catalogResult] = await Promise.all([
        supabaseRequest("world_npcs?select=id,location,name,description,faction,personality,available_actions,rank_requirement,required_permission&active=eq.true&order=location.asc,name.asc"),
        supabaseRequest("world_trade_catalog?select=item_key,title,buy_price,sell_price,rank_requirement,required_permission,active&active=eq.true").catch(() => ({ data: [] }))
      ]);
      const rank = RANKS.indexOf(identity.rank);
      const npcs = (npcResult.data || []).filter(npc => {
        if (npc.rank_requirement && rank < RANKS.indexOf(npc.rank_requirement)) return false;
        if (npc.required_permission && !identity.permissions.includes(npc.required_permission)) return false;
        return true;
      }).map(npc => {
        const localRep = Number(identity.reputations?.[npc.location] || 0);
        return {
          ...npc,
          disposition: computeNpcDisposition(npc, identity, localRep)
        };
      });

      const tradeCatalog = (catalogResult.data || []).map(item => {
        const lockedByRank = Boolean(item.rank_requirement && rank < RANKS.indexOf(item.rank_requirement));
        const lockedByPerm = Boolean(item.required_permission && !identity.permissions.includes(item.required_permission));
        const disp = computeNpcDisposition({ name: "Merchant" }, identity, Number(identity.reputations?.village || 0));
        return {
          itemKey: item.item_key,
          title: item.title,
          buyPrice: Math.max(1, Math.round(Number(item.buy_price) * (1 - disp.priceDiscount))),
          baseBuyPrice: Number(item.buy_price),
          sellPrice: Number(item.sell_price) + disp.tributeBonus,
          locked: lockedByRank || lockedByPerm,
          requiredPermission: item.required_permission || null,
          rankRequirement: item.rank_requirement || null
        };
      });

      return json(res, 200, { success: true, identity, npcs, tradeCatalog });
    } catch (error) {
      console.error("World NPC registry:", error);
      return json(res, 503, { success: false, error: "The living realm's NPC registry awaits installation." });
    }
  }

  if (req.method !== "POST") return methodNotAllowed(res, ["GET", "POST"]);
  if (!await consumeRateLimit("world-action:" + identity.id + ":" + getClientIp(req), 60, 30)) {
    return json(res, 429, { success: false, error: "The realm has recorded too many actions. Pause before proceeding." }, { "Retry-After": "60" });
  }

  const body = req.body || {};
  const action = cleanString(body.action, 30);
  try {
    if (action === "interact") {
      const location = cleanString(body.location, 30);
      const interaction = cleanString(body.interaction, 30);
      const npcId = cleanString(body.npcId, 64);
      if (!LOCATIONS.has(location) || !ACTIONS.has(interaction) || !/^[0-9a-f-]{36}$/i.test(npcId)) {
        return json(res, 400, { success: false, error: "Invalid realm interaction." });
      }
      const result = await supabaseRequest("rpc/resolve_world_interaction", {
        method: "POST",
        body: JSON.stringify({
          p_member_id: identity.id,
          p_location: location,
          p_npc_id: npcId,
          p_interaction: interaction,
          p_payload: body.payload && typeof body.payload === "object" && !Array.isArray(body.payload) ? body.payload : {}
        })
      });
      return json(res, 200, { success: true, result: result.data });
    }

    if (action === "sacrifice") {
      const amount = Number(body.amount);
      if (!Number.isSafeInteger(amount) || amount < 1 || amount > 1000000) {
        return json(res, 400, { success: false, error: "Enter a valid amount of Soul Tribute." });
      }
      const result = await supabaseRequest("rpc/sacrifice_soul_tribute", {
        method: "POST",
        body: JSON.stringify({ p_member_id: identity.id, p_amount: amount })
      });
      return json(res, 200, { success: true, offering: result.data });
    }

    return json(res, 400, { success: false, error: "Unknown world action." });
  } catch (error) {
    const message = String(error.message || "");
    if (/insufficient soul tribute|insufficient.*tribute|not enough tribute/i.test(message)) return json(res, 409, { success: false, error: "You do not have enough Soul Tribute for this action." });
    if (/insufficient inventory/i.test(message)) return json(res, 409, { success: false, error: "You do not have enough of that item to complete the trade." });
    if (/insufficient market stock/i.test(message)) return json(res, 409, { success: false, error: "The merchant does not have enough stock for that purchase." });
    if (/cooldown/i.test(message)) return json(res, 429, { success: false, error: "This encounter needs time to recover. Return shortly." });
    if (/permission|rank|locked|forbidden/i.test(message)) return json(res, 403, { success: false, error: "Your current standing does not permit this action." });
    if (/unavailable|not found|choose a valid|already been defeated|action unavailable/i.test(message)) return json(res, 400, { success: false, error: "The inhabitant cannot complete that action." });
    console.error("World action error:", error);
    return json(res, 503, { success: false, error: "The realm could not resolve this action." });
  }
}
