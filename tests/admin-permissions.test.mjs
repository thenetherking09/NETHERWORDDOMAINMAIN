import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = path => readFile(new URL(path, import.meta.url), "utf8");

test("each active control API enforces its dedicated castle permission", async () => {
  const handlers = [
    ["../api/_handlers/admin/broadcast.js", "ADMIN_BROADCAST"],
    ["../api/_handlers/admin/community.js", "ADMIN_COMMUNITY"],
    ["../api/_handlers/admin/metrics.js", "ADMIN_STATISTICS"],
    ["../api/_handlers/admin/moderation.js", "ADMIN_MODERATION"],
    ["../api/_handlers/admin/oracle.js", "ADMIN_ORACLE"],
    ["../api/_handlers/telegram.js", "ADMIN_SYSTEM"]
  ];
  for (const [path, permission] of handlers) {
    const source = await read(path);
    assert.match(source, /requireCastlePermission/);
    assert.ok(source.includes(permission), path + " must enforce " + permission);
    assert.doesNotMatch(source, /requireAdmin\s*\(/, path + " must not use the legacy shared admin session");
  }
});

test("gallery and system configuration require separate permissions", async () => {
  const source = await read("../api/_handlers/admin/config.js");
  assert.match(source, /scope === "gallery"[\s\S]*ADMIN_GALLERY/);
  assert.match(source, /scope === "system"[\s\S]*ADMIN_SYSTEM/);
  assert.match(source, /needsGallery[\s\S]*ADMIN_GALLERY/);
  assert.match(source, /needsSystem[\s\S]*ADMIN_SYSTEM/);
});

test("database migration deactivates outside staff and disables legacy RPG RPCs", async () => {
  const source = await read("../database/netherworld_castle_completion.sql");
  assert.ok(source.includes("where active = true"));
  assert.ok(source.includes("'castle_gate','grand_hall','oracle_walkway','envoy_walkway'"));
  assert.ok(source.includes("revoke execute on function %s from public, anon, authenticated, service_role"));
  assert.ok(source.includes("'sacrifice_soul_tribute'"));
  assert.ok(source.includes("'resolve_world_quest'"));
});

test("local API fallback contains Castle staff only, not RPG loops", async () => {
  const source = await read("../api/_lib/supabase.js");
  assert.ok(source.includes("resolve_castle_staff_interaction"));
  assert.ok(source.includes("castle_bootstrap_sovereign"));
  assert.doesNotMatch(source, /\b(?:quest|trade|combat|attack|loot|tribute|shrine|village|forest)\b/i);
  assert.doesNotMatch(source, /resolve_world_interaction|sacrifice_soul_tribute|resolve_world_quest|world_trade_catalog|gallery_reward_pool/);
});

test("retired RPG and legacy registry APIs are not mounted", async () => {
  const router = await read("../api/[...path].js");
  for (const route of ["/api/world/quests", "/api/admin/rewards", "/api/admin/registry", "/api/royal-registry", "/api/admin/auth"]) {
    assert.ok(!router.includes(route), "retired route must stay unmounted: " + route);
  }
});

test("legacy shared-secret admin login is not routed or used by Realm Control", async () => {
  const [router, script, html] = await Promise.all([
    read("../api/[...path].js"),
    read("../JS/admin.js"),
    read("../admin/admin.html")
  ]);
  assert.doesNotMatch(router, /\/api\/admin\/auth/);
  assert.match(router, /\/api\/admin\/oracle/);
  assert.match(script, /\/api\/castle-authority/);
  assert.doesNotMatch(script, /\/api\/admin\/auth|authenticateAdmin|NETHER_ADMIN_CODE/);
  assert.match(html, /id="control-room" hidden/);
  assert.doesNotMatch(html, /admin-auth-form|admin-preview-enter-btn|Secret Incantation/);
});

test("Oracle requires a member Signet and enforces Imperial settings", async () => {
  const [server, client] = await Promise.all([
    read("../api/_handlers/oracle.js"),
    read("../JS/oracle.js")
  ]);
  assert.ok(server.includes("loadWorldIdentity(req)"));
  assert.ok(server.includes("Bind your Signet before entering the Oracle Walkway."));
  assert.ok(server.includes("castle_oracle_settings?select=enabled,voice_enabled,max_history,memory_limit,maintenance_message"));
  assert.ok(server.includes('const memoryKey = "member-" + identity.id'));
  assert.ok(server.includes("voiceEnabled"));
  assert.ok(server.includes('const memoryKey = "member-" + identity.id'));
  assert.ok(!server.includes("body.signet"));
  assert.ok(!client.includes("signet: userSignet"));
});

test("imperial broadcasts publish to the in-castle decree archive", async () => {
  const [broadcast, leaderboard] = await Promise.all([
    read("../api/_handlers/admin/broadcast.js"),
    read("../api/_handlers/leaderboard.js")
  ]);
  assert.ok(broadcast.includes('requireCastlePermission(req, res, "ADMIN_BROADCAST")'));
  assert.ok(broadcast.includes('supabaseRequest("world_broadcast_events"'));
  assert.ok(broadcast.includes('event_key: "imperial_decree"'));
  assert.ok(broadcast.includes('location: "grand_hall"'));
  assert.ok(broadcast.indexOf('supabaseRequest("world_broadcast_events"') < broadcast.indexOf("https://api.telegram.org"));
  assert.ok(leaderboard.includes("event_key=eq.imperial_decree"));
});

test("public Community Hall messages do not disclose Signets or private chamber names", async () => {
  const [source, client] = await Promise.all([
    read("../api/_handlers/realm-messages.js"),
    read("../JS/contact.js")
  ]);
  assert.ok(source.includes("display_name,rank,title,channel,message,created_at"));
  assert.ok(!source.includes("chamber: row.chamber"));
  assert.ok(!source.includes("identity.signet"));
  assert.ok(!client.includes("m.chamber"));
  assert.ok(!client.includes("whisper-chamber-tag"));
});

test("public Members Registry exposes only display name, rank and title", async () => {
  const source = await read("../api/_handlers/leaderboard.js");
  assert.ok(source.includes("const publicRegistry = activeMembers.slice(0, 15).map(({ displayName, rank, title }) => ({"));
  assert.ok(source.includes("leaderboard: publicRegistry"));
  assert.ok(!source.includes("signet"));
  assert.ok(!source.includes("chamber"));
  assert.ok(!source.includes("floor_number"));
});

test("database enforces the approved rank-to-floor allocation", async () => {
  const source = await read("../database/netherworld_castle_completion.sql");
  assert.ok(source.includes("when new.rank = 'Emperor' then 3"));
  assert.ok(source.includes("when new.rank in ('King','Duke','Marquis') then 2"));
  assert.ok(source.includes("create trigger castle_enforce_member_rank_floor"));
});

test("Empress remains Emperor-tier residence access without sovereign authority", async () => {
  const [migration, authority] = await Promise.all([
    read("../database/netherworld_castle_completion.sql"),
    read("../api/_handlers/castle-authority.js")
  ]);
  assert.ok(migration.includes("set rank_code = 'Emperor'"));
  assert.ok(migration.includes("p_rank <> 'Emperor'"));
  assert.ok(migration.includes("'chamber.imperial'"));
  assert.ok(authority.includes('if (!sovereign) return json(res,403,{success:false,error:"Only the Emperor may grant noble rank or title."});'));
});

test("the founder bootstrap client uses the server's canonical action", async () => {
  const [client, server] = await Promise.all([
    read("../JS/emperor-bootstrap.js"),
    read("../api/_handlers/castle-authority.js")
  ]);
  assert.ok(client.includes('action:"bootstrap_sovereign"'));
  assert.ok(server.includes('action, 40) === "bootstrap_sovereign"'));
  assert.ok(client.includes('identity?.signet !== "NETHERWORLD DOMAIN EMPEROR"'));
});

test("the authority member directory does not disclose other members' Signets", async () => {
  const source = await read("../api/_handlers/castle-authority.js");
  assert.match(source, /members\?select=id,display_name,status,is_banned,joined_at/);
  assert.doesNotMatch(source, /members\?select=[^"]*signet/);
});

test("moderation and statistics responses avoid exposing Signets and visitor keys", async () => {
  const [moderation, metrics, oracle] = await Promise.all([
    read("../api/_handlers/admin/moderation.js"),
    read("../api/_handlers/admin/metrics.js"),
    read("../api/_handlers/admin/oracle.js")
  ]);
  assert.doesNotMatch(moderation, /members\?select=[^"]*signet/);
  assert.doesNotMatch(metrics, /visitor_metrics\?select=[^"]*visitor_key/);
  assert.doesNotMatch(oracle, /memberSignet\s*:/);
});
