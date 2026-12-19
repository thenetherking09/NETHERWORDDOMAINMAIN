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

/** Empress is an Emperor-tier appointment with Imperial residence access, but is never the configured sovereign. */
export function getAssignableTitles(titles = [], rank = "Commoner") {
  const selectedRank = String(rank || "Commoner");
  return (Array.isArray(titles) ? titles : []).filter(item =>
    item?.rank_code === selectedRank
  );
}

/** Emperor-tier residents (Emperor and appointed Empress) receive Imperial residence access, not administrative authority. */
export function hasRequiredAccessPermission(identity, permission) {
  if (permission === "chamber.imperial" && identity?.rank === "Emperor") return true;
  return Array.isArray(identity?.permissions) && identity.permissions.includes(permission);
}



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
 * Contextual Castle staff greeting. This is dialogue presentation only and
 * never grants chamber access, rank, or administrative authority.
 */
export function computeNpcDisposition(npc = {}, identity = {}) {
  const rank = String(identity.rank || "Commoner");
  const rankLevel = getRankIndex(rank);
  const name = String(identity.displayName || "member").slice(0, 80);
  const npcName = String(npc.name || "the castle resident").slice(0, 80);
  const attitude = rankLevel >= getRankIndex("Duke") ? "formal" : "courteous";
  const greeting = rankLevel >= getRankIndex("Duke")
    ? `${npcName} acknowledges your ${rank} standing. How may I assist?`
    : `Greetings, ${name}. How may I assist you within the Castle?`;
  return { attitude, greeting };
}