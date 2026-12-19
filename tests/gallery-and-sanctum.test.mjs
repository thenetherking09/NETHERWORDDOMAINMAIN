import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { GALLERY_VAULTS } from "../lib/realm-rules.mjs";

const read = path => readFile(new URL(path, import.meta.url), "utf8");

test("Upper Floors page links exactly the ten canonical Gallery corridors", async () => {
  const [html, client, server] = await Promise.all([
    read("../HTML/gallery-and-sanctum.html"),
    read("../JS/gallery-and-sanctum.js"),
    read("../server.mjs")
  ]);
  assert.equal(GALLERY_VAULTS.length, 10);
  assert.match(html, /id="corridor-grid"/);
  assert.match(client, /GALLERY_VAULTS\.forEach/);
  assert.match(client, /\/HTML\/gallery\.html\?vault=/);
  assert.match(server, /\["\/upper-floors", "\/HTML\/gallery-and-sanctum\.html"\]/);
});

test("Upper Floors uses existing server-backed staff and sovereign authority endpoints", async () => {
  const [client, router, authority, broadcast] = await Promise.all([
    read("../JS/gallery-and-sanctum.js"),
    read("../api/[...path].js"),
    read("../api/_handlers/castle-authority.js"),
    read("../api/_handlers/admin/broadcast.js")
  ]);
  assert.match(client, /\/api\/castle-staff/);
  assert.match(client, /\/api\/castle-authority/);
  assert.match(client, /\/api\/admin\/broadcast/);
  assert.match(client, /data\.authority\?\.isSovereign/);
  assert.match(router, /\["\/api\/castle-staff", castleStaff\]/);
  assert.match(router, /\["\/api\/castle-authority", castleAuthority\]/);
  assert.match(authority, /action==="set_permissions"/);
  assert.match(broadcast, /req\.body\?\.message/);
  assert.doesNotMatch(client, /localStorage|is_empress|isEmpress/);
});
