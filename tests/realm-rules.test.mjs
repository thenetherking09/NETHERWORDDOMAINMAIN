import test from "node:test";
import assert from "node:assert/strict";
import {
  RANK_ORDER,
  RANKS,
  GALLERY_VAULTS,
  VAULT_KEYS,
  normalizeVaultKey,
  getVaultMeta,
  getRankIndex,
  hasMinimumRank,
  validateRegistryDecree,
  validateVisitorChamberChoice
} from "../lib/realm-rules.mjs";

test("rank order is canonical and backward compatible", () => {
  assert.deepEqual(RANKS, RANK_ORDER);
  assert.deepEqual(RANK_ORDER, [
    "Commoner", "Baron", "Viscount", "Count",
    "Marquis", "Duke", "King", "Emperor"
  ]);
  assert.equal(getRankIndex("Emperor"), 7);
  assert.equal(hasMinimumRank("Duke", "Baron"), true);
  assert.equal(hasMinimumRank("Commoner", "Baron"), false);
});

test("Gallery Wing contains exactly the ten approved corridors", () => {
  assert.equal(GALLERY_VAULTS.length, 10);
  assert.equal(new Set(VAULT_KEYS).size, 10);
  assert.deepEqual(GALLERY_VAULTS.map(item => item.label), [
    "OTM", "OTN", "CLEAVE", "TAPE", "STUFF",
    "MIX", "HANDGAG", "BLINDFOLD", "OTHER", "HALL OF FAME"
  ]);
  assert.equal(normalizeVaultKey("hall of fame"), "HallOfFame");
  assert.equal(normalizeVaultKey("blind-fold"), "Blindfold");
  assert.equal(getVaultMeta("OTM").color, "#7A1C24");
});

test("only the configured canonical Signet can hold Emperor rank", () => {
  const canonical = "NETHERWORLD DOMAIN EMPEROR";
  const valid = validateRegistryDecree({
    rank: "Emperor",
    chamber: "Imperial Chamber",
    targetSignet: canonical,
    emperorSignet: canonical
  });
  assert.equal(valid.valid, true);

  const impostor = validateRegistryDecree({
    rank: "Emperor",
    chamber: "Imperial Chamber",
    targetSignet: "Netherworld Emperor",
    emperorSignet: canonical
  });
  assert.equal(impostor.valid, false);
  assert.equal(impostor.status, 403);
});

test("configured Emperor cannot be demoted and Imperial Chamber stays exclusive", () => {
  const canonical = "NETHERWORLD DOMAIN EMPEROR";
  const demotion = validateRegistryDecree({
    rank: "King",
    chamber: "Royal Chamber",
    targetSignet: canonical,
    emperorSignet: canonical
  });
  assert.equal(demotion.valid, false);

  const chamberImpostor = validateRegistryDecree({
    rank: "King",
    chamber: "Imperial Chamber",
    targetSignet: "Another Member",
    emperorSignet: canonical
  });
  assert.equal(chamberImpostor.valid, false);
});

test("ordinary members cannot select the Imperial Chamber", () => {
  const result = validateVisitorChamberChoice({
    chamber: "Imperial Chamber",
    rank: "Commoner",
    permissions: []
  });
  assert.equal(result.valid, false);
  assert.equal(result.status, 403);
});
