import { createHash } from "node:crypto";
import { supabaseRequest } from "./supabase.js";

const COOKIE = "nether-member-session";
const hash = value => createHash("sha256").update(value).digest("hex");

function readCookie(req) {
  const parts = String(req.headers.cookie || "").split(";");
  const item = parts.map(x => x.trim()).find(x => x.startsWith(COOKIE + "="));
  if (!item) return "";
  try { return decodeURIComponent(item.slice(COOKIE.length + 1)); } catch { return ""; }
}

export async function loadAuthenticatedMember(req) {
  const token = readCookie(req);
  if (!token) return null;
  const sessions = await supabaseRequest(
    "member_sessions?select=id,member_id&token_hash=eq." + encodeURIComponent(hash(token)) +
    "&expires_at=gt." + encodeURIComponent(new Date().toISOString()) + "&limit=1"
  );
  const session = Array.isArray(sessions.data) ? sessions.data[0] : null;
  if (!session) return null;
  const members = await supabaseRequest(
    "members?select=id,signet,display_name,status,is_flagged,is_banned,joined_at,last_seen_at&id=eq." +
    encodeURIComponent(session.member_id) + "&limit=1"
  );
  const member = Array.isArray(members.data) ? members.data[0] : null;
  if (!member || member.status !== "active" || member.is_banned) return null;
  return member;
}

export async function loadWorldIdentity(req) {
  const member = await loadAuthenticatedMember(req);
  if (!member) return null;

  let profile = {};
  let reputations = {};
  let permissions = [];
  let achievements = [];
  let inventory = [];
  try {
    const r = await supabaseRequest("member_world_profiles?select=rank,chamber,title,soul_tribute,oracle_trust,created_at,updated_at&member_id=eq." +
      encodeURIComponent(member.id) + "&limit=1");
    profile = Array.isArray(r.data) ? (r.data[0] || {}) : {};
  } catch {}
  try {
    const r = await supabaseRequest("member_reputations?select=location,reputation&member_id=eq." +
      encodeURIComponent(member.id));
    for (const row of (Array.isArray(r.data) ? r.data : [])) reputations[row.location] = Number(row.reputation) || 0;
  } catch {}
  try {
    const now = encodeURIComponent(new Date().toISOString());
    const r = await supabaseRequest("member_permissions?select=permission,granted,metadata&member_id=eq." +
      encodeURIComponent(member.id) + "&granted=eq.true&revoked_at=is.null&or=(expires_at.is.null,expires_at.gt." + now + ")");
    permissions = (Array.isArray(r.data) ? r.data : []).map(x => x.permission);
  } catch {}
  try {
    const r = await supabaseRequest("world_inventory?select=item_key,quantity,metadata&member_id=eq." +
      encodeURIComponent(member.id) + "&quantity=gt.0&order=updated_at.desc");
    inventory = Array.isArray(r.data) ? r.data : [];
  } catch {}
  try {
    const r = await supabaseRequest("member_achievements?select=achievement_key,title,earned_at&member_id=eq." +
      encodeURIComponent(member.id) + "&order=earned_at.desc&limit=30");
    achievements = Array.isArray(r.data) ? r.data : [];
  } catch {}

  return {
    id: member.id,
    signet: member.signet,
    displayName: member.display_name || member.signet,
    status: member.status,
    rank: profile.rank || "Commoner",
    chamber: profile.chamber || "Unchosen Chamber",
    title: profile.title || "",
    soulTribute: Math.max(0, Number(profile.soul_tribute) || 0),
    oracleTrust: Number(profile.oracle_trust) || 0,
    reputations,
    permissions,
    achievements,
    inventory,
    joinedAt: member.joined_at
  };
}
