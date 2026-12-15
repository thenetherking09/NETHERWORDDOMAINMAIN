import { supabaseRequest, json, methodNotAllowed } from "../_lib/supabase.js";
import { sortLeaderboard } from "../../lib/realm-rules.mjs";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET") return methodNotAllowed(res, ["GET"]);

  try {
    const startOfDay = new Date();
    startOfDay.setUTCHours(0, 0, 0, 0);
    const dayIso = startOfDay.toISOString();

    const [membersRes, profilesRes, visitorsTotalRes, visitorsTodayRes, soulsTodayRes, decreesRes] = await Promise.all([
      supabaseRequest("members?select=id,signet,display_name,status,is_banned,joined_at&limit=500"),
      supabaseRequest("member_world_profiles?select=member_id,rank,chamber,title,soul_tribute,oracle_trust&limit=500"),
      supabaseRequest("visitor_metrics?select=id&limit=1", { headers: { Prefer: "count=exact" } }),
      supabaseRequest(`visitor_metrics?select=id&last_seen=gte.${encodeURIComponent(dayIso)}&limit=1`, { headers: { Prefer: "count=exact" } }),
      supabaseRequest(`members?select=id&joined_at=gte.${encodeURIComponent(dayIso)}&limit=1`, { headers: { Prefer: "count=exact" } }),
      supabaseRequest("world_broadcast_events?select=id,event_key,message,created_at&order=id.desc&limit=8")
    ]);

    const extractCount = result => {
      const range = result?.response?.headers?.get("content-range") || "";
      const match = range.match(/\/(\d+)$/);
      return match ? Number(match[1]) : (Array.isArray(result?.data) ? result.data.length : 0);
    };

    const profileMap = new Map((profilesRes.data || []).map(p => [p.member_id, p]));
    const joined = (membersRes.data || []).map(m => {
      const p = profileMap.get(m.id) || {};
      return {
        displayName: m.display_name || m.signet,
        rank: p.rank || "Commoner",
        chamber: p.chamber || "Unchosen Chamber",
        title: p.title || "",
        soulTribute: Math.max(0, Number(p.soul_tribute) || 0),
        status: m.status || "active",
        isBanned: Boolean(m.is_banned),
        joinedAt: m.joined_at
      };
    });

    return json(res, 200, {
      success: true,
      dailyVisitors: extractCount(visitorsTodayRes),
      dailySoulsBound: extractCount(soulsTodayRes),
      totalVisitors: extractCount(visitorsTotalRes),
      totalSoulsBound: joined.length,
      leaderboard: sortLeaderboard(joined, 15),
      recentDecrees: Array.isArray(decreesRes.data) ? decreesRes.data : []
    });
  } catch (error) {
    console.error("Leaderboard error:", error);
    return json(res, 500, { success: false, error: "The Royal Scroll could not be unrolled." });
  }
}
