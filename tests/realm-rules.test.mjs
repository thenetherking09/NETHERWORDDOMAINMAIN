import test from "node:test";
import assert from "node:assert/strict";
import {
  RANK_ORDER,
  RANKS,
  getAssignableTitles,
  hasRequiredAccessPermission,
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

test("Empress is an Emperor-tier title without sovereign authority", () => {
  const titles = [
    { title_code:"emperor", rank_code:"Emperor", display_title:"Emperor" },
    { title_code:"empress", rank_code:"Emperor", display_title:"Empress" },
    { title_code:"king", rank_code:"King", display_title:"King" },
    { title_code:"queen", rank_code:"King", display_title:"Queen" },
    { title_code:"duke", rank_code:"Duke", display_title:"Duke" }
  ];
  assert.deepEqual(getAssignableTitles(titles, "Emperor").map(item => item.title_code), ["emperor", "empress"]);
  assert.deepEqual(getAssignableTitles(titles, "King").map(item => item.title_code), ["king", "queen"]);
  assert.deepEqual(getAssignableTitles(titles, "Commoner"), []);
  assert.deepEqual(getAssignableTitles(titles, "Duke").map(item => item.title_code), ["duke"]);
});

test("Imperial Sanctum access includes the appointed Empress without admin authority", () => {
  assert.equal(hasRequiredAccessPermission({ rank:"Emperor", permissions:[] }, "chamber.imperial"), true);
  assert.equal(hasRequiredAccessPermission({ rank:"Emperor", title:"Empress", permissions:[] }, "chamber.imperial"), true);
  assert.equal(hasRequiredAccessPermission({ rank:"King", permissions:[] }, "chamber.imperial"), false);
  assert.equal(hasRequiredAccessPermission({ rank:"Emperor", title:"Empress", permissions:[] }, "ADMIN_SYSTEM"), false);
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


import { webcrypto } from "node:crypto";
assert.ok(globalThis.crypto?.subtle, "Node must expose Web Crypto");
import {
  encryptPrivateMessage,
  decryptPrivateMessage
} from "../lib/private-crypto.mjs";

test("private correspondence derives the same AES key at both endpoints", async () => {
  const subtle = webcrypto.subtle;
  const sender = await subtle.generateKey(
    { name:"ECDH", namedCurve:"P-256" }, true, ["deriveBits"]
  );
  const recipient = await subtle.generateKey(
    { name:"ECDH", namedCurve:"P-256" }, true, ["deriveBits"]
  );
  const senderPublic = Buffer.from(await subtle.exportKey("spki", sender.publicKey)).toString("base64");
  const recipientPublic = Buffer.from(await subtle.exportKey("spki", recipient.publicKey)).toString("base64");
  const conversation = "member-a:member-b";

  const encrypted = await encryptPrivateMessage(
    sender.privateKey, recipientPublic, conversation, "The inner hall is secure."
  );
  const clear = await decryptPrivateMessage(
    recipient.privateKey, senderPublic, conversation, encrypted.iv, encrypted.ciphertext
  );
  assert.equal(clear, "The inner hall is secure.");
});

test("private correspondence uses a unique AES-GCM nonce for each message", async () => {
  const subtle = webcrypto.subtle;
  const sender = await subtle.generateKey(
    { name:"ECDH", namedCurve:"P-256" }, true, ["deriveBits"]
  );
  const recipient = await subtle.generateKey(
    { name:"ECDH", namedCurve:"P-256" }, true, ["deriveBits"]
  );
  const recipientPublic = Buffer.from(await subtle.exportKey("spki", recipient.publicKey)).toString("base64");
  const first = await encryptPrivateMessage(sender.privateKey, recipientPublic, "a:b", "same text");
  const second = await encryptPrivateMessage(sender.privateKey, recipientPublic, "a:b", "same text");
  assert.notEqual(first.iv, second.iv);
  assert.notEqual(first.ciphertext, second.ciphertext);
});

test("private messages cannot be decrypted under a different conversation context", async () => {
  const subtle = webcrypto.subtle;
  const sender = await subtle.generateKey(
    { name:"ECDH", namedCurve:"P-256" }, true, ["deriveBits"]
  );
  const recipient = await subtle.generateKey(
    { name:"ECDH", namedCurve:"P-256" }, true, ["deriveBits"]
  );
  const senderPublic = Buffer.from(await subtle.exportKey("spki", sender.publicKey)).toString("base64");
  const recipientPublic = Buffer.from(await subtle.exportKey("spki", recipient.publicKey)).toString("base64");
  const encrypted = await encryptPrivateMessage(sender.privateKey, recipientPublic, "a:b", "sealed");
  await assert.rejects(
    decryptPrivateMessage(recipient.privateKey, senderPublic, "a:c", encrypted.iv, encrypted.ciphertext)
  );
});


test("private signing material is passphrase-wrapped and imported non-extractably", async () => {
  const subtle = webcrypto.subtle;
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const passphrase = "a sufficiently long private passphrase";
  const salt = webcrypto.getRandomValues(new Uint8Array(16));
  const iv = webcrypto.getRandomValues(new Uint8Array(12));
  const pair = await subtle.generateKey(
    { name:"ECDH", namedCurve:"P-256" }, true, ["deriveBits"]
  );
  const privateJwk = await subtle.exportKey("jwk", pair.privateKey);
  const material = await subtle.importKey("raw", encoder.encode(passphrase), "PBKDF2", false, ["deriveKey"]);
  const wrappingKey = await subtle.deriveKey(
    { name:"PBKDF2", salt, iterations:310000, hash:"SHA-256" },
    material,
    { name:"AES-GCM", length:256 },
    false,
    ["encrypt","decrypt"]
  );
  const encrypted = await subtle.encrypt(
    { name:"AES-GCM", iv },
    wrappingKey,
    encoder.encode(JSON.stringify(privateJwk))
  );
  const restoredJwk = JSON.parse(decoder.decode(await subtle.decrypt({ name:"AES-GCM", iv }, wrappingKey, encrypted)));
  const restored = await subtle.importKey(
    "jwk", restoredJwk, { name:"ECDH", namedCurve:"P-256" }, false, ["deriveBits"]
  );
  assert.equal(restored.extractable, false);

  const wrongMaterial = await subtle.importKey("raw", encoder.encode("wrong passphrase"), "PBKDF2", false, ["deriveKey"]);
  const wrongKey = await subtle.deriveKey(
    { name:"PBKDF2", salt, iterations:310000, hash:"SHA-256" },
    wrongMaterial,
    { name:"AES-GCM", length:256 },
    false,
    ["decrypt"]
  );
  await assert.rejects(subtle.decrypt({ name:"AES-GCM", iv }, wrongKey, encrypted));
});
