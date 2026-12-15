(() => {
  "use strict";
  const RANKS = ["Commoner", "Baron", "Viscount", "Count", "Marquise", "King", "Emperor"];
  const LOCATION_LABELS = {
    oracle: "Oracle Chamber",
    contact: "Royal Summons",
    village: "Village of the Damned",
    forest: "Forest of Wailing Souls",
    shrine: "Shrine of the Nether Emperor",
    gallery: "Grand Archive",
    soul: "Soul Chamber"
  };

  function locationKey() {
    const path = location.pathname.toLowerCase();
    if (path.includes("oracle")) return "oracle";
    if (path.includes("contact")) return "contact";
    if (path.includes("village")) return "village";
    if (path.includes("forest")) return "forest";
    if (path.includes("shrine")) return "shrine";
    if (path.includes("gallery")) return "gallery";
    if (path.includes("profile")) return "soul";
    return "castle";
  }

  function safeText(value) {
    return String(value ?? "").replace(/[<>]/g, "").slice(0, 100);
  }

  function recognitionLine(identity, locationKeyValue) {
    const rank = RANKS.includes(identity.rank) ? identity.rank : "Commoner";
    const name = safeText(identity.displayName || identity.signet || "Unknown Soul");
    const reputation = Number(identity.reputations?.[locationKeyValue] || 0);
    const permissionCount = Array.isArray(identity.permissions) ? identity.permissions.length : 0;
    const label = LOCATION_LABELS[locationKeyValue] || "The Castle";
    if (rank === "Emperor") return "THE EMPEROR HAS RETURNED. THE " + label.toUpperCase() + " KNOWS ITS SOVEREIGN.";
    if (reputation >= 50) return name.toUpperCase() + ", THE " + label.toUpperCase() + " REMEMBERS YOUR DEEDS.";
    if (permissionCount) return rank.toUpperCase() + " " + name.toUpperCase() + " — SPECIAL PRIVILEGES RECOGNIZED.";
    return rank.toUpperCase() + " " + name.toUpperCase() + " — YOUR PRESENCE IS RECORDED.";
  }

  function render(identity) {
    window.NetherWorldIdentity = identity;
    document.documentElement.dataset.netherRank = safeText(identity.rank || "Commoner").toLowerCase();
    document.documentElement.dataset.netherLocation = locationKey();

    const signet = document.getElementById("signet-display");
    if (signet) signet.textContent = "THE ARCHIVE RECOGNIZES: " + safeText(identity.displayName || identity.signet);

    let panel = document.getElementById("nether-identity-seal");
    if (!panel) {
      panel = document.createElement("aside");
      panel.id = "nether-identity-seal";
      panel.setAttribute("aria-live", "polite");
      panel.innerHTML = '<span class="identity-seal-kicker">ROYAL REGISTRY</span><strong class="identity-seal-name"></strong><span class="identity-seal-rank"></span><p class="identity-seal-recognition"></p>';
      document.body.appendChild(panel);
    }
    panel.querySelector(".identity-seal-name").textContent = safeText(identity.displayName || identity.signet);
    panel.querySelector(".identity-seal-rank").textContent = safeText(identity.rank || "Commoner") + (identity.title ? " · " + safeText(identity.title) : "");
    panel.querySelector(".identity-seal-recognition").textContent = recognitionLine(identity, locationKey()) + "\\nSOUL TRIBUTE: " + String(Math.max(0, Number(identity.soulTribute) || 0)) + " · LOCAL REPUTATION: " + String(Number(identity.reputations?.[locationKey()] || 0));
    panel.hidden = false;
    document.dispatchEvent(new CustomEvent("netherworld:identity-ready", { detail: identity }));
  }

  async function hydrate() {
    if (window.__NETHER_HUD_ACTIVE__) return;
    try {
      const response = await fetch("/api/identity", { credentials: "same-origin", cache: "no-store" });
      const data = await response.json();
      if (data.success && data.authenticated && data.identity) render(data.identity);
      else document.documentElement.dataset.netherIdentity = "unbound";
    } catch {
      document.documentElement.dataset.netherIdentity = "unavailable";
    }
  }

  window.NetherWorldIdentityEngine = { hydrate, render, locationKey };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", hydrate, { once: true });
  else hydrate();
})();
