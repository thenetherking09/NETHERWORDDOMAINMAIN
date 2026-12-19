/**
 * Canonical shared rules for the Netherworld Castle client and API.
 * Keep rank, title, chamber access and administrative permissions independent.
 */

export const RANK_ORDER = Object.freeze([
  "Commoner", "Baron", "Viscount", "Count", "Marquis", "Duke", "King", "Emperor"
]);

const RANK_COLORS = Object.freeze({
  Commoner: "#b8b2a8",
  Baron: "#8f9aab",
  Viscount: "#8aabb8",
  Count: "#b69a78",
  Marquis: "#a58ac7",
  Duke: "#c4a0d2",
  King: "#d8b45e",
  Emperor: "#f5d061"
});

export const RANK_META = Object.freeze(Object.fromEntries(
  RANK_ORDER.map((rank, index) => [rank, {
    rank,
    level: index,
    badge: ["◇", "♜", "♖", "♛", "✥", "♜", "♕", "♛"][index],
    color: RANK_COLORS[rank]
  }])
));

export const ADMIN_ASSIGNABLE_RANKS = Object.freeze([
  "Commoner", "Baron", "Viscount", "Count", "Marquis", "Duke", "King"
]);

export const getRankIndex = rank => {
  const index = RANK_ORDER.indexOf(String(rank || "Commoner"));
  return index < 0 ? 0 : index;
};

export const hasMinimumRank = (rank, minimum) =>
  getRankIndex(rank) >= getRankIndex(minimum);

export const EMPEROR_CHAMBER = "Imperial Chamber";

export const VISITOR_CHAMBER_THEMES = Object.freeze([
  "Ashen Alcove",
  "Candlelit Study",
  "Obsidian Cell",
  "Velvet Bower",
  "Moonlit Cloister"
]);

export const SPECIAL_CHAMBERS = Object.freeze([
  "Baronial Chamber",
  "Viscount's Chamber",
  "Count's Chamber",
  "Marquisate Chamber",
  "Ducal Chamber",
  "Royal Chamber"
]);

export function validateVisitorChamberChoice({ chamber, rank = "Commoner", permissions = [] } = {}) {
  const clean = String(chamber || "").trim().replace(/\s+/g, " ");
  if (!clean || clean.length > 60 || /[<>\u0000-\u001f]/.test(clean)) {
    return { valid: false, status: 400, error: "Chamber names must contain 1 to 60 safe characters." };
  }
  if (clean === EMPEROR_CHAMBER && rank !== "Emperor") {
    return { valid: false, status: 403, error: "The Imperial Chamber is reserved for the configured Emperor." };
  }
  if (SPECIAL_CHAMBERS.includes(clean) &&
      !hasMinimumRank(rank, "Baron") &&
      !permissions.includes("chamber.special")) {
    return { valid: false, status: 403, error: "Noble chambers require Baron rank or an explicit chamber permission." };
  }
  return { valid: true, chamber: clean };
}

const galleryRows = [
  ["Otm", "I", "OTM", "#7A1C24", "#FF4D5E", "The OTM Gallery Corridor"],
  ["Otn", "II", "OTN", "#1E2952", "#6C8CFF", "The OTN Gallery Corridor"],
  ["Cleave", "III", "CLEAVE", "#7C3F11", "#F59E0B", "The Cleave Gallery Corridor"],
  ["Tape", "IV", "TAPE", "#374151", "#EAB308", "The Tape Gallery Corridor"],
  ["Stuff", "V", "STUFF", "#14532D", "#34D399", "The Stuff Gallery Corridor"],
  ["Mix", "VI", "MIX", "#4C1D95", "#C084FC", "The Mix Gallery Corridor"],
  ["Handgag", "VII", "HANDGAG", "#1F171A", "#E11D48", "The Handgag Gallery Corridor"],
  ["Blindfold", "VIII", "BLINDFOLD", "#0F172A", "#FBBF24", "The Blindfold Gallery Corridor"],
  ["Other", "IX", "OTHER", "#134E4A", "#2DD4BF", "The Other Gallery Corridor"],
  ["HallOfFame", "X", "HALL OF FAME", "#78350F", "#FDE047", "The Hall of Fame"]
];

export const GALLERY_VAULTS = Object.freeze(galleryRows.map(([key, numeral, label, color, accent, tagline]) => ({
  key, numeral, label, color, accent, tagline
})));

export const VAULT_KEYS = Object.freeze(GALLERY_VAULTS.map(vault => vault.key));


export function normalizeVaultKey(value) {
  const input = String(value || "").trim().toLowerCase().replace(/[\s_-]+/g, "");
  if (!input) return null;
  return GALLERY_VAULTS.find(vault =>
    vault.key.toLowerCase().replace(/[\s_-]+/g, "") === input ||
    vault.label.toLowerCase().replace(/[\s_-]+/g, "") === input
  )?.key || null;
}


export const getVaultMeta = value => {
  const key = normalizeVaultKey(value);
  return GALLERY_VAULTS.find(vault => vault.key === key) || null;
};

export function sortLeaderboard(members = [], limit = 15) {
  const rankOrder = Object.fromEntries(RANK_ORDER.map((rank, index) => [rank, index]));
  return (Array.isArray(members) ? [...members] : [])
    .filter(member => member?.status !== "inactive" && !member?.isBanned)
    .sort((a, b) =>
      (rankOrder[b?.rank] ?? 0) - (rankOrder[a?.rank] ?? 0) ||
      String(a?.displayName || "").localeCompare(String(b?.displayName || ""))
    )
    .slice(0, Math.max(0, Number(limit) || 15));
}


// Backwards-compatible exports used by the existing API handlers.
// Keep this alias while older handlers are migrated to RANK_ORDER.
export const RANKS = RANK_ORDER;

/**
 * Validate a Royal Registry update without allowing an administrator to
 * manufacture a second Emperor or change the configured Emperor's rank.
 * Administrative permissions are deliberately validated separately from rank.
 */
export function validateRegistryDecree({
  rank,
  chamber,
  permissions = [],
  targetSignet = "",
  emperorSignet = ""
} = {}) {
  const cleanRank = String(rank || "").trim();
  const cleanChamber = String(chamber || "").trim().replace(/\\s+/g, " ");
  const cleanPermissions = Array.isArray(permissions)
    ? permissions.filter(value => typeof value === "string" && /^[A-Z][A-Z0-9_]{1,63}$/.test(value))
    : [];

  if (!RANK_ORDER.includes(cleanRank)) {
    return { valid: false, status: 400, error: "Choose a valid castle rank." };
  }
  if (!cleanChamber || cleanChamber.length > 80 || /[<>\\u0000-\\u001f]/.test(cleanChamber)) {
    return { valid: false, status: 400, error: "Choose a valid chamber name." };
  }

  const isConfiguredEmperor = Boolean(
    String(emperorSignet).trim() &&
    String(targetSignet).trim().toLowerCase() === String(emperorSignet).trim().toLowerCase()
  );

  if (cleanRank === "Emperor" && !isConfiguredEmperor) {
    return { valid: false, status: 403, error: "The Emperor's title is reserved for the configured sovereign Signet." };
  }
  if (isConfiguredEmperor && cleanRank !== "Emperor") {
    return { valid: false, status: 403, error: "The configured Emperor cannot be demoted or reassigned." };
  }
  if (cleanChamber === EMPEROR_CHAMBER && !isConfiguredEmperor) {
    return { valid: false, status: 403, error: "The Imperial Chamber is reserved for the configured Emperor." };
  }

  return {
    valid: true,
    rank: cleanRank,
    chamber: cleanChamber,
    permissions: cleanPermissions
  };
}

/**
 * Shared NPC disposition used by the legacy world API. This is presentation
 * and response logic only; it does not grant access or administrative powers.
 */
export function computeNpcDisposition(npc = {}, identity = {}, reputation = 0) {
  const rank = String(identity.rank || "Commoner");
  const rankLevel = getRankIndex(rank);
  const rep = Math.max(-100, Math.min(100, Number(reputation) || 0));
  const tributeBonus = Math.max(0, Math.min(5, Math.floor(rankLevel / 2) + Math.floor(Math.max(0, rep) / 25)));
  const priceDiscount = Math.max(0, Math.min(0.2, rankLevel * 0.015 + Math.max(0, rep) * 0.001));
  const attitude = rep >= 40 ? "warm" : rep >= 10 ? "respectful" : rep <= -25 ? "wary" : "measured";
  const name = String(identity.displayName || identity.signet || "traveller").slice(0, 80);
  const npcName = String(npc.name || "the castle resident").slice(0, 80);
  const greeting = rep >= 40
    ? `Welcome back, ${name}. ${npcName} is pleased to see you.`
    : rankLevel >= getRankIndex("Duke")
      ? `Your standing is recognized. How may I assist you?`
      : `Greetings, ${name}. How may I assist you within the castle?`;
  return { attitude, greeting, tributeBonus, priceDiscount };
}

/**
 * Select an eligible legacy Gallery reward using its configured weight.
 * This helper remains for compatibility with historical API routes.
 */
export function selectShrineReward(rewards = [], tributeAmount = 0) {
  if (!Array.isArray(rewards)) return null;
  const eligible = rewards.filter(item =>
    item && item.active !== false &&
    Number(item.tribute_cost || 0) <= Number(tributeAmount || 0) &&
    Number(item.weight ?? 1) > 0
  );
  if (!eligible.length) return null;
  const totalWeight = eligible.reduce((sum, item) => sum + Math.max(0, Number(item.weight) || 0), 0);
  if (!totalWeight) return null;
  let cursor = Math.random() * totalWeight;
  for (const item of eligible) {
    cursor -= Math.max(0, Number(item.weight) || 0);
    if (cursor < 0) return item;
  }
  return eligible[eligible.length - 1];
}
