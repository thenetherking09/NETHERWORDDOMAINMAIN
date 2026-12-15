import { computeNpcDisposition, RANK_META } from "/lib/realm-rules.mjs";

(() => {
  "use strict";
  const locationKey = document.body.classList.contains("village-room")
    ? "village"
    : document.body.classList.contains("forest-room")
    ? "forest"
    : document.body.classList.contains("shrine-room")
    ? "shrine"
    : "";
  if (!locationKey) return;
  const root = document.getElementById("world-interactions");
  if (!root) return;

  const allowed = ["talk", "trade", "quest", "loot", "attack", "help", "investigate"];
  const titleCase = value => String(value || "").replace(/_/g, " ").replace(/\b\w/g, x => x.toUpperCase());

  const DEFAULT_CATALOG = [
    { itemKey: "village_trade_goods", title: "Village Trade Goods", buyPrice: 4, sellPrice: 2, locked: false },
    { itemKey: "found_relic", title: "Found Relic", buyPrice: 12, sellPrice: 6, locked: false },
    { itemKey: "hunted_trophy", title: "Hunted Trophy", buyPrice: 18, sellPrice: 9, locked: false },
    { itemKey: "blackthorn_herb", title: "Blackthorn Herb", buyPrice: 6, sellPrice: 3, locked: false },
    { itemKey: "ashen_token", title: "Ashen Token", buyPrice: 10, sellPrice: 5, locked: false }
  ];

  function node(tag, cls, text) {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text !== undefined) el.textContent = text;
    return el;
  }

  function showStatus(message, isError = false) {
    const status = root.querySelector("[data-world-status]");
    if (status) {
      status.textContent = message;
      status.dataset.state = isError ? "error" : "ok";
    }
    if (window.NetherUI?.toast && isError) {
      window.NetherUI.toast(message, "error");
    }
  }

  async function send(payload) {
    const response = await fetch("/api/world", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "The realm did not answer.");
    return data;
  }

  function refreshInventoryDisplay(identity) {
    const invEl = root.querySelector(".world-player-inventory");
    if (!invEl || !identity) return;
    const inventory = Array.isArray(identity.inventory) ? identity.inventory.filter(i => Number(i.quantity) > 0) : [];
    invEl.textContent = inventory.length
      ? "CARRIED RELICS: " + inventory.map(i => String(i.item_key).split("_").join(" ") + " × " + Number(i.quantity)).join(" · ")
      : "CARRIED RELICS: NONE";
  }

  function renderNPC(npc, identity, tradeCatalog) {
    const card = node("article", "world-npc-card");
    const localRep = Number(identity?.reputations?.[locationKey] || 0);
    const disp = npc.disposition || computeNpcDisposition(npc, identity, localRep);
    const discountPct = Math.round((disp.priceDiscount || 0) * 100);

    const head = node("div", "world-npc-head");
    head.append(node("span", "world-npc-faction", titleCase(npc.faction || "Unaligned")));
    const badge = node(
      "span",
      "world-disposition-badge",
      `ATTITUDE: ${String(disp.attitude || "Wary").toUpperCase()}${discountPct > 0 ? ` · ${discountPct}% OFF` : ""}`
    );
    head.append(badge);
    card.append(head);

    card.append(node("h3", "", npc.name || "Unknown Presence"));
    card.append(node("p", "world-npc-description", npc.description || "The figure watches without speaking."));

    const dialogue = node("p", "world-npc-dialogue", disp.greeting || npc.personality || "The figure waits silently.");
    dialogue.setAttribute("aria-live", "polite");
    card.append(dialogue);

    const actions = node("div", "world-npc-actions");
    const available = Array.isArray(npc.available_actions) ? npc.available_actions.filter(x => allowed.includes(x)) : ["talk"];

    let tradeDrawer = null;

    function openTradeDrawer() {
      if (tradeDrawer) {
        tradeDrawer.hidden = !tradeDrawer.hidden;
        return;
      }
      tradeDrawer = node("div", "world-trade-drawer");
      tradeDrawer.append(node("h4", "", `BARTER WITH ${String(npc.name).toUpperCase()} (${disp.attitude.toUpperCase()} TERMS)`));

      const grid = node("div", "world-trade-grid");

      const dirLabel = document.createElement("label");
      dirLabel.textContent = "DIRECTION";
      const dirSelect = document.createElement("select");
      dirSelect.innerHTML = `<option value="buy">BUY (Tribute)</option><option value="sell">SELL Relic</option>`;
      dirLabel.append(dirSelect);

      const itemLabel = document.createElement("label");
      itemLabel.textContent = "GOODS & RELICS";
      const itemSelect = document.createElement("select");
      const items = Array.isArray(tradeCatalog) && tradeCatalog.length ? tradeCatalog : DEFAULT_CATALOG;
      items.forEach(item => {
        const opt = document.createElement("option");
        opt.value = item.itemKey;
        opt.disabled = Boolean(item.locked);
        opt.textContent = item.locked
          ? `🔒 ${item.title} (Requires ${item.requiredPermission || item.rankRequirement})`
          : `${item.title} · Buy ${item.buyPrice} / Sell ${item.sellPrice}`;
        itemSelect.append(opt);
      });
      itemLabel.append(itemSelect);

      const qtyLabel = document.createElement("label");
      qtyLabel.textContent = "QTY";
      const qtyInput = document.createElement("input");
      qtyInput.type = "number";
      qtyInput.min = "1";
      qtyInput.max = "10";
      qtyInput.value = "1";
      qtyLabel.append(qtyInput);

      grid.append(dirLabel, itemLabel, qtyLabel);

      const btnRow = node("div", "world-trade-actions");
      const execBtn = node("button", "interactive", "EXECUTE TRADE");
      execBtn.type = "button";
      const closeBtn = node("button", "interactive", "CLOSE");
      closeBtn.type = "button";
      closeBtn.addEventListener("click", () => { tradeDrawer.hidden = true; });

      execBtn.addEventListener("click", async () => {
        execBtn.disabled = true;
        try {
          const qty = Math.max(1, Math.min(10, Number(qtyInput.value) || 1));
          const result = await send({
            action: "interact",
            location: locationKey,
            npcId: npc.id,
            interaction: "trade",
            payload: { direction: dirSelect.value, itemKey: itemSelect.value, quantity: qty }
          });
          const outcome = result.result || {};
          const spoken = outcome.narrative || outcome.message || "The bargain is sealed.";
          dialogue.textContent = spoken;
          showStatus(spoken);
          if (outcome.soulTribute !== undefined) {
            root.querySelectorAll("[data-tribute-balance]").forEach(el => {
              el.textContent = String(outcome.soulTribute);
            });
          }
          window.NetherWorldState?.event("npc_interaction", { location: locationKey, npcId: npc.id, interaction: "trade" });
          window.dispatchEvent(new CustomEvent("netherworld:world-action", { detail: { location: locationKey, npcId: npc.id, interaction: "trade" } }));
          window.NetherWorldIdentityEngine?.hydrate();
          // Re-fetch lightweight world snapshot for updated inventory text
          fetch("/api/world", { credentials: "same-origin", cache: "no-store" })
            .then(r => r.json())
            .then(d => d?.identity && refreshInventoryDisplay(d.identity))
            .catch(() => {});
        } catch (error) {
          showStatus(error.message, true);
        } finally {
          execBtn.disabled = false;
        }
      });

      btnRow.append(execBtn, closeBtn);
      tradeDrawer.append(grid, btnRow);
      card.append(tradeDrawer);
    }

    available.forEach(action => {
      const button = node("button", "interactive", titleCase(action));
      button.type = "button";
      button.addEventListener("click", async () => {
        if (action === "trade") {
          openTradeDrawer();
          return;
        }
        actions.querySelectorAll("button").forEach(x => { x.disabled = true; });
        showStatus("THE " + String(npc.name).toUpperCase() + " CONSIDERS YOUR ACTION...");
        try {
          const result = await send({ action: "interact", location: locationKey, npcId: npc.id, interaction: action });
          const outcome = result.result || {};
          const spoken = outcome.narrative || outcome.message || "The encounter has been entered into the chronicle.";
          dialogue.textContent = spoken;
          showStatus(spoken);
          if (outcome.defeated) showStatus((outcome.message || "The encounter is over.") + " TROPHY CLAIMED.");
          if (outcome.soulTribute !== undefined) {
            root.querySelectorAll("[data-tribute-balance]").forEach(el => {
              el.textContent = String(outcome.soulTribute);
            });
          }
          window.NetherWorldState?.event("npc_interaction", { location: locationKey, npcId: npc.id, interaction: action });
          window.dispatchEvent(new CustomEvent("netherworld:world-action", { detail: { location: locationKey, npcId: npc.id, interaction: action } }));
          window.NetherWorldIdentityEngine?.hydrate();
          fetch("/api/world", { credentials: "same-origin", cache: "no-store" })
            .then(r => r.json())
            .then(d => d?.identity && refreshInventoryDisplay(d.identity))
            .catch(() => {});
        } catch (error) {
          showStatus(error.message, true);
        } finally {
          actions.querySelectorAll("button").forEach(x => { x.disabled = false; });
        }
      });
      actions.append(button);
    });

    card.append(actions);
    return card;
  }

  function renderOffering(identity) {
    if (locationKey !== "shrine") return;
    const altar = node("section", "world-altar");
    altar.append(node("span", "world-npc-faction", "THE NETHER EMPEROR'S ALTAR"));
    altar.append(node("h2", "", "SACRIFICE SOUL TRIBUTE FOR GALLERY CARDS (<30s)"));

    const balance = node("p", "world-tribute-balance", "AVAILABLE SOUL TRIBUTE: ");
    const valStrong = node("strong", "", String(identity?.soulTribute || 0));
    valStrong.dataset.tributeBalance = "true";
    balance.append(valStrong);
    altar.append(balance);

    const hint = node("p", "world-npc-description", "Minimum threshold: 10 Soul Tribute for a Rare/Common Shrine Video Card, 25+ for Epic & higher drops.");
    altar.append(hint);

    const amount = document.createElement("input");
    amount.type = "number";
    amount.min = "1";
    amount.step = "1";
    amount.max = "1000000";
    amount.value = "10";
    amount.placeholder = "Amount to sacrifice (e.g. 10 or 25)";
    amount.setAttribute("aria-label", "Amount of Soul Tribute to sacrifice");

    const offer = node("button", "interactive", "SACRIFICE TRIBUTE AT THE ALTAR");
    offer.type = "button";
    const result = node("div", "world-offering-result");

    offer.addEventListener("click", async () => {
      offer.disabled = true;
      try {
        const data = await send({ action: "sacrifice", amount: Number(amount.value) });
        const card = data.offering?.card || data.offering || {};
        if (data.offering?.soulTribute !== undefined) {
          root.querySelectorAll("[data-tribute-balance]").forEach(el => {
            el.textContent = String(data.offering.soulTribute);
          });
        }
        result.replaceChildren();
        result.append(node("strong", "", "THE SHRINE HAS ACCEPTED YOUR OFFERING"));
        if (card.title || card.name) result.append(node("h3", "", card.title || card.name));
        if (card.rarity) result.append(node("p", "", "RARITY: " + titleCase(card.rarity)));
        if (card.duration_seconds !== undefined) result.append(node("p", "", "DURATION: " + card.duration_seconds + " SECONDS (<30s)"));

        if (card.downloadUrl) {
          const link = node("a", "interactive", "DOWNLOAD COMPLETE VIDEO");
          link.href = card.downloadUrl;
          link.rel = "noopener";
          link.download = "";
          result.append(link);
        } else if (card.id) {
          result.append(node("p", "", "SEALED TO YOUR GRIMOIRE. Preparing private video seal..."));
          try {
            const downloadResponse = await fetch("/api/gallery-card/download?id=" + encodeURIComponent(card.id), { credentials: "same-origin", cache: "no-store" });
            const downloadData = await downloadResponse.json();
            if (!downloadResponse.ok) throw new Error(downloadData.error || "Secure download unavailable.");
            const link = node("a", "interactive", "DOWNLOAD COMPLETE VIDEO");
            link.href = downloadData.url;
            link.rel = "noopener";
            link.download = "";
            result.append(link);
          } catch (downloadError) {
            result.append(node("p", "", downloadError.message));
          }
        }
        if (!card.title && !card.name && !card.id) {
          result.append(node("p", "", String(data.offering?.message || "A new offering has been recorded.")));
        }
        window.NetherWorldState?.event("shrine_sacrifice", { amount: Number(amount.value) });
        window.NetherWorldIdentityEngine?.hydrate();
        document.dispatchEvent(new CustomEvent("netherworld:identity-ready"));
        showStatus("THE OFFERING IS COMPLETE.");
      } catch (error) {
        result.textContent = error.message;
        showStatus(error.message, true);
      } finally {
        offer.disabled = false;
      }
    });

    altar.append(amount, offer, result);
    root.append(altar);
  }

  async function init() {
    root.replaceChildren(node("p", "world-loading", "THE REALM IS LISTENING..."));
    try {
      const response = await fetch("/api/world", { credentials: "same-origin", cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "World registry unavailable.");
      root.replaceChildren();

      const rank = data.identity?.rank || "Commoner";
      const meta = RANK_META[rank] || RANK_META.Commoner;

      const heading = node("div", "world-interactions-heading");
      heading.append(node("span", "world-npc-faction", "LIVING WORLD · RANK-RECOGNIZED ENCOUNTERS"));
      heading.append(
        node(
          "h2",
          "",
          locationKey === "village"
            ? "THE VILLAGERS REMEMBER"
            : locationKey === "forest"
            ? "VOICES BETWEEN THE TREES"
            : "THE SHRINE'S ATTENDANTS"
        )
      );
      heading.append(node("p", "", "Earn Soul Tribute through talking, trading, looting, or hunting, then sacrifice at the Shrine for <30s Gallery Card videos."));
      heading.append(
        node(
          "p",
          "world-player-standing",
          `${meta.badge} RECOGNIZED AS: ${rank.toUpperCase()} ${String(data.identity?.displayName || data.identity?.signet || "UNKNOWN SOUL").toUpperCase()} · ${Number(data.identity?.reputations?.[locationKey] || 0)} LOCAL REP · ⚡ ${Number(data.identity?.soulTribute || 0)} SOUL TRIBUTE`
        )
      );

      const invEl = node("p", "world-player-inventory", "");
      heading.append(invEl);
      root.append(heading);
      refreshInventoryDisplay(data.identity);

      const npcs = (data.npcs || []).filter(npc => npc.location === locationKey);
      npcs.forEach(npc => root.append(renderNPC(npc, data.identity, data.tradeCatalog || [])));
      if (!npcs.length) {
        root.append(node("p", "world-empty", "No known inhabitants are present."));
      }

      renderOffering(data.identity);
      const status = node("p", "world-action-status", "Your presence is known to the living realm.");
      status.dataset.worldStatus = "true";
      root.append(status);
      window.dispatchEvent(new Event("netherworld:world-ready"));
    } catch (error) {
      root.replaceChildren(node("p", "world-empty", error.message));
    }
  }

  init();
})();
