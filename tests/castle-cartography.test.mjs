import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = path => readFile(new URL(path, import.meta.url), "utf8");

test("3D cartography presents the castle as the complete world", async () => {
  const html = await read("../HTML/map.html");
  assert.match(html, /data-floor="all" data-initial-floor="all"/);
  assert.match(html, /ENTIRE CASTLE/);
  assert.match(html, /F3 · IMPERIAL SANCTUM/);
  assert.match(html, /F2 · GALLERY WING/);
  assert.match(html, /F1 · FIRST FLOOR/);
  assert.match(html, /BASEMENT · CHAMBER OF SOULS/);
  assert.doesNotMatch(html, /OUTER REALM|SOULS BOUND|TRIBUTE LEADERBOARD|HTML\/village\.html/i);
});

test("castle registry uses membership and noble-title language", async () => {
  const html = await read("../HTML/map.html");
  const client = await read("../JS/castle-3d.js");
  assert.match(html, /MEMBERS REGISTERED TODAY/);
  assert.match(html, /TOTAL REGISTERED MEMBERS/);
  assert.match(html, /NOBLE RANK &amp; TITLE REGISTRY/);
  assert.match(client, /dailySoulsBound/);
  assert.match(client, /totalSoulsBound/);
  assert.match(client, /F3 · IMPERIAL SANCTUM/);
  assert.match(client, /BASEMENT · CHAMBER OF SOULS/);
  assert.match(client, /this\.focusFloor\(this\.activeFloor\)/);
});
