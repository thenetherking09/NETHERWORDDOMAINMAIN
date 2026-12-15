import { requireAdmin } from "../../_lib/admin-auth.js";
import { supabaseRequest, json, methodNotAllowed, cleanString } from "../../_lib/supabase.js";
import {
  RANKS,
  ADMIN_ASSIGNABLE_RANKS,
  SPECIAL_CHAMBERS,
  VISITOR_CHAMBER_THEMES,
  validateRegistryDecree
} from "../../../lib/realm-rules.mjs";

const PERMISSIONS = new Set([
  "oracle.deep_archive", "oracle.memory_vault", "oracle.vision_chamber", "oracle.creation_chamber",
  "contact.priority", "contact.high_priority", "contact.royal_correspondence", "contact.direct_royal_channel",
  "gallery.special_download", "gallery.hall_of_fame", "gallery.bind_relic",
  "shrine.tier_1", "shrine.tier_2", "shrine.tier_3", "shrine.forbidden_offerings",
  "village.noble_market", "village.trade_license", "forest.hidden_paths",
  "community.council", "chamber.special", "archive.forbidden"
]);

async function relayDecreeToTelegram(text) {
  const token = process.env.TELEGRAM_TOKEN || process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId || !text) return;
  try {
    await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text: `👑 <b>ROYAL REGISTRY DECREE</b>\n\n${text}`,
        parse_mode: "HTML"
      })
    });
  } catch (err) {
    console.warn("Telegram decree relay skipped:", err?.message || err);
  }
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  try {
    const admin = await requireAdmin(req, res);
    if (!admin) return;

    if (req.method === "GET") {
      const [members, profiles, permissions] = await Promise.all([
        supabaseRequest("members?select=id,signet,display_name,status,is_flagged,is_banned,joined_at,last_seen_at&order=joined_at.desc&limit=500"),
        supabaseRequest("member_world_profiles?select=member_id,rank,chamber,title,soul_tribute,oracle_trust"),
        supabaseRequest("member_permissions?select=member_id,permission,granted")
      ]);
      const profileById = new Map((profiles.data || []).map(x => [x.member_id, x]));
      const permsById = new Map();
      for (const p of permissions.data || []) {
        if (!p.granted) continue;
        const list = permsById.get(p.member_id) || [];
        list.push(p.permission);
        permsById.set(p.member_id, list);
      }
      const result = (members.data || []).map(m => {
        const p = profileById.get(m.id) || {};
        return {
          id: m.id, signet: m.signet, displayName: m.display_name || m.signet,
          status: m.status, isFlagged: m.is_flagged, isBanned: m.is_banned,
          rank: p.rank || "Commoner", chamber: p.chamber || "Unchosen Chamber",
          title: p.title || "", soulTribute: Number(p.soul_tribute) || 0,
          oracleTrust: Number(p.oracle_trust) || 0, permissions: permsById.get(m.id) || []
        };
      });
      return json(res, 200, {
        success: true,
        members: result,
        ranks: RANKS,
        assignableRanks: ADMIN_ASSIGNABLE_RANKS,
        specialChambers: SPECIAL_CHAMBERS,
        visitorChambers: VISITOR_CHAMBER_THEMES
      });
    }

    if (req.method !== "POST") return methodNotAllowed(res, ["GET", "POST"]);
    const body = req.body || {};
    const memberId = cleanString(body.memberId, 64);
    const rank = cleanString(body.rank, 30);
    const chamber = cleanString(body.chamber, 80);
    const title = cleanString(body.title, 80);
    const reason = cleanString(body.reason, 500);
    const permissions = Array.isArray(body.permissions)
      ? [...new Set(body.permissions.map(x => cleanString(x, 80)).filter(x => PERMISSIONS.has(x)))].slice(0, 30)
      : [];

    if (!memberId || !/^[0-9a-f-]{36}$/i.test(memberId)) {
      return json(res, 400, { success: false, error: "Select a valid soul from the registry." });
    }

    const target = await supabaseRequest("members?select=id,signet,display_name&id=eq." + encodeURIComponent(memberId) + "&limit=1");
    const targetMember = Array.isArray(target.data) ? target.data[0] : null;
    if (!targetMember) {
      return json(res, 404, { success: false, error: "Soul not found in the registry." });
    }

    const sovereignSignet = cleanString(process.env.NETHER_EMPEROR_SIGNET, 100);
    const check = validateRegistryDecree({
      rank,
      chamber,
      permissions,
      targetSignet: targetMember.signet,
      emperorSignet: sovereignSignet
    });
    if (!check.valid) {
      return json(res, check.status, { success: false, error: check.error });
    }

    const result = await supabaseRequest("rpc/royal_registry_update_member", {
      method: "POST",
      body: JSON.stringify({
        p_member_id: memberId,
        p_rank: check.rank,
        p_chamber: check.chamber,
        p_title: title || null,
        p_permissions: permissions,
        p_reason: reason || null,
        p_announce: true,
        p_emperor_signet: sovereignSignet
      })
    });

    const nameLabel = targetMember.display_name || targetMember.signet;
    const titlePhrase = title ? `, styled "${title}"` : "";
    const decreeText = `Royal Decree: ${nameLabel} stands as ${check.rank} within ${check.chamber}${titlePhrase}.`;

    // Ensure Community Room Decrees ledger records it in live Supabase mode too (in-memory RPC inserts it already).
    if (process.env.SUPABASE_URL && process.env.SUPABASE_SECRET_KEY) {
      try {
        await supabaseRequest("realm_messages", {
          method: "POST",
          headers: { Prefer: "return=minimal" },
          body: JSON.stringify({
            visitor_key: "royal-herald",
            display_name: "ROYAL HERALD",
            message: decreeText,
            status: "published"
          })
        });
      } catch (e) {
        console.warn("Community decree post failed:", e?.message || e);
      }
    }

    await relayDecreeToTelegram(decreeText);

    return json(res, 200, {
      success: true,
      registry: result.data,
      announced: Boolean(result.data?.announced ?? true),
      decree: decreeText
    });
  } catch (error) {
    console.error("Royal Registry error:", error);
    const status = Number(error.status) === 503 ? 503 : (Number(error.status) || 500);
    return json(res, status, { success: false, error: error.message || "The Royal Registry could not complete this decree." });
  }
}
