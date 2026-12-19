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

test("Gallery Wing keeps exactly ten corridors and presents saved content without RPG rewards", async () => {
  const [rules, html, otm, cleave, tape, client] = await Promise.all([
    read("../lib/realm-rules.mjs"),
    read("../HTML/gallery.html"),
    read("../HTML/gallery-otm.html"),
    read("../HTML/gallery-cleave.html"),
    read("../HTML/gallery-tape.html"),
    read("../JS/gallery.js")
  ]);
  assert.match(rules, /galleryRows = \[/);
  assert.match(rules, /Hall of Fame/);
  assert.match(html, /SECOND FLOOR · GALLERY WING/);
  assert.match(html, /CORRIDOR X · HIGHEST HONOURS/);
  for (const page of [html, otm, cleave, tape]) {
    assert.match(page, /SAVE IMAGE/);
    assert.match(page, /SAVE CLIP/);
    assert.doesNotMatch(page, /BIND IMAGE|BIND CLIP|BOUND SOULS GRIMOIRE|THE EMPEROR'S CHOSEN/i);
  }
  assert.match(client, /gallery_item_saved/);
  assert.match(client, /Curse-scan gameplay was retired/);
  assert.doesNotMatch(client, /CURSE SCAN|curse_scan|HIGH OMEN|ACTIVE CURSE DETECTED/);
});
