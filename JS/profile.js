import {
  GALLERY_VAULTS,
  VAULT_KEYS,
  RANK_META,
  VISITOR_CHAMBER_THEMES,
  SPECIAL_CHAMBERS,
  EMPEROR_CHAMBER,
  hasMinimumRank
} from "/lib/realm-rules.mjs";

document.addEventListener("DOMContentLoaded", async () => {
  const $ = id => document.getElementById(id);
  const tabs = [...document.querySelectorAll(".profile-tabs button")];

  tabs.forEach(button => {
    button.setAttribute("aria-selected", button.classList.contains("active") ? "true" : "false");
    button.addEventListener("click", () => {
      tabs.forEach(tab => {
        tab.classList.toggle("active", tab === button);
        tab.setAttribute("aria-selected", tab === button ? "true" : "false");
      });
      document.querySelectorAll(".profile-panel").forEach(panel => {
        const active = panel.id === "panel-" + button.dataset.panel;
        panel.hidden = !active;
        panel.classList.toggle("active", active);
      });
    });
  });

  // Populate 10 gallery vaults in #filter-vault
  const vaultSelect = $("filter-vault");
  if (vaultSelect) {
    GALLERY_VAULTS.forEach(v => {
      const opt = document.createElement("option");
      opt.value = v.key;
      opt.textContent = v.numeral + " · " + v.label;
      vaultSelect.appendChild(opt);
    });
  }

  // Inline sign-out confirmation (no window.confirm)
  const endBtn = $("end-member-session");
  const endConfirmRow = $("end-session-confirm");
  endBtn?.addEventListener("click", () => {
    if (endConfirmRow) endConfirmRow.hidden = false;
  });
  $("cancel-end-session")?.addEventListener("click", () => {
    if (endConfirmRow) endConfirmRow.hidden = true;
  });
  $("confirm-end-session")?.addEventListener("click", async () => {
    try {
      await fetch("/api/members", { method: "DELETE", credentials: "same-origin", cache: "no-store" });
      window.location.href = "/HTML/index.html";
    } catch {
      showMessage("Could not end the session. Please try again.", true);
    }
  });

  let library = null;
  let currentIdentity = window.NetherWorldIdentity || null;
  const formatDate = value => value ? new Date(value).toLocaleDateString() : "—";

  const localLegacyItems = () => {
    try {
      const items = JSON.parse(localStorage.getItem("grimoire-souls") || "[]");
      return Array.isArray(items) ? items : [];
    } catch {
      return [];
    }
  };

  async function api(action, extra = {}, method = "POST") {
    const response = await fetch("/api/member-library", {
      method,
      credentials: "same-origin",
      cache: "no-store",
      headers: method === "GET" ? {} : { "Content-Type": "application/json" },
      ...(method === "GET" ? {} : { body: JSON.stringify({ action, ...extra }) })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "The Grimoire request failed.");
    return data;
  }

  function showMessage(message, error = false) {
    const note = $("profile-note");
    if (note) {
      note.textContent = message;
      note.classList.toggle("error", error);
    }
    if (window.NetherUI?.toast) {
      window.NetherUI.toast(message, error ? "error" : "success");
    }
  }

  function renderIdentityStanding(identity) {
    currentIdentity = identity || currentIdentity;
    const rank = currentIdentity?.rank || "Commoner";
    const meta = RANK_META[rank] || RANK_META.Commoner;
    const chamber = currentIdentity?.chamber || "Unchosen Chamber";
    const title = currentIdentity?.title || "";
    const tribute = Number(currentIdentity?.soulTribute || 0);
    const perms = Array.isArray(currentIdentity?.permissions) ? currentIdentity.permissions : [];

    const sealBadge = $("profile-seal-badge");
    if (sealBadge) {
      sealBadge.textContent = meta.badge;
      sealBadge.style.color = meta.color;
      sealBadge.style.borderColor = meta.color;
    }

    const rankPill = $("profile-rank-pill");
    if (rankPill) {
      rankPill.textContent = `${meta.badge} ${rank.toUpperCase()}`;
      rankPill.style.color = meta.color;
      rankPill.style.borderColor = meta.color;
    }

    const chamberPill = $("profile-chamber-pill");
    if (chamberPill) chamberPill.textContent = `CHAMBER: ${chamber.toUpperCase()}`;

    const titlePill = $("profile-title-pill");
    if (titlePill) {
      if (title) {
        titlePill.textContent = `TITLE: ${title.toUpperCase()}`;
        titlePill.hidden = false;
      } else {
        titlePill.hidden = true;
      }
    }

    if ($("profile-tribute")) $("profile-tribute").textContent = String(tribute);
    if ($("history-rank")) $("history-rank").textContent = rank;
    if ($("history-chamber")) $("history-chamber").textContent = chamber;
    if ($("history-title")) $("history-title").textContent = title || "—";
    if ($("history-tribute")) $("history-tribute").textContent = String(tribute);
    if ($("chamber-current-label")) $("chamber-current-label").textContent = `Current Chamber: ${chamber}`;

    // Privilege matrix
    const privBox = $("profile-privileges");
    if (privBox) {
      privBox.replaceChildren();
      const baseChecks = [
        { label: "Basement Chamber", unlocked: Boolean(currentIdentity) },
        { label: "Council Hall (Baron+)", unlocked: hasMinimumRank(rank, "Baron") || perms.includes("community.council") },
        { label: "Noble Chambers (Baron+)", unlocked: hasMinimumRank(rank, "Baron") || perms.includes("chamber.special") },
        { label: "Priority Summons", unlocked: hasMinimumRank(rank, "Baron") || perms.includes("contact.priority") },
        { label: "Royal Correspondence (Count+)", unlocked: hasMinimumRank(rank, "Count") || perms.includes("contact.royal_correspondence") },
        { label: "Imperial Administration (authorized)", unlocked: rank === "Emperor" || perms.some(permission => permission.startsWith("ADMIN_")) }
      ];
      baseChecks.forEach(item => {
        const chip = document.createElement("span");
        chip.className = "priv-chip" + (item.unlocked ? "" : " locked");
        chip.textContent = (item.unlocked ? "✓ " : "🔒 ") + item.label;
        privBox.appendChild(chip);
      });
      perms.forEach(perm => {
        const chip = document.createElement("span");
        chip.className = "priv-chip";
        chip.textContent = "✦ " + perm.replace(/\./g, " · ").toUpperCase();
        privBox.appendChild(chip);
      });
    }

    renderChambers();
  }

  async function selectChamber(chamberName) {
    const statusEl = $("chamber-status-msg");
    if (statusEl) {
      statusEl.textContent = "RESCULPTING YOUR CHAMBER OF SOULS...";
      statusEl.classList.remove("error");
    }
    try {
      const response = await fetch("/api/identity", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chamber: chamberName })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Could not update chamber.");
      if (data.identity) {
        window.NetherWorldIdentityEngine?.render?.(data.identity);
        renderIdentityStanding(data.identity);
      }
      if (statusEl) statusEl.textContent = `CHAMBER CLAIMED: ${chamberName.toUpperCase()}`;
      showMessage(`Chamber updated to ${chamberName}.`);
    } catch (error) {
      if (statusEl) {
        statusEl.textContent = error.message;
        statusEl.classList.add("error");
      }
      showMessage(error.message, true);
    }
  }

  function renderChambers() {
    const visitorGrid = $("visitor-chambers-grid");
    const nobleGrid = $("noble-chambers-grid");
    const rank = currentIdentity?.rank || "Commoner";
    const perms = Array.isArray(currentIdentity?.permissions) ? currentIdentity.permissions : [];
    const activeChamber = currentIdentity?.chamber || "Unchosen Chamber";
    const canNoble = hasMinimumRank(rank, "Baron") || perms.includes("chamber.special");

    if (visitorGrid) {
      visitorGrid.replaceChildren();
      VISITOR_CHAMBER_THEMES.forEach(name => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "chamber-option-btn" + (activeChamber === name ? " active" : "");
        btn.disabled = !currentIdentity;
        btn.innerHTML = `<strong>${name}</strong><span>${activeChamber === name ? "ACTIVE CHAMBER" : "MINIMALIST QUARTERS · CLAIM"}</span>`;
        btn.addEventListener("click", () => selectChamber(name));
        visitorGrid.appendChild(btn);
      });
    }

    if (nobleGrid) {
      nobleGrid.replaceChildren();
      SPECIAL_CHAMBERS.forEach(name => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "chamber-option-btn" + (activeChamber === name ? " active" : "");
        btn.disabled = !currentIdentity || !canNoble;
        btn.innerHTML = `<strong>${name}</strong><span>${
          !canNoble ? "🔒 REQUIRES BARON+ OR DECREE" : (activeChamber === name ? "ACTIVE NOBLE CHAMBER" : "NOBLE QUARTERS · CLAIM")
        }</span>`;
        btn.addEventListener("click", () => selectChamber(name));
        nobleGrid.appendChild(btn);
      });

      const empBtn = document.createElement("button");
      empBtn.type = "button";
      empBtn.className = "chamber-option-btn" + (activeChamber === EMPEROR_CHAMBER ? " active" : "");
      empBtn.disabled = rank !== "Emperor";
      empBtn.innerHTML = `<strong>${EMPEROR_CHAMBER}</strong><span>${
        rank === "Emperor" ? "♛ SOVEREIGN THRONE SANCTUM" : "🔒 NETHER EMPEROR ONLY"
      }</span>`;
      empBtn.addEventListener("click", () => selectChamber(EMPEROR_CHAMBER));
      nobleGrid.appendChild(empBtn);
    }
  }

  $("chamber-custom-form")?.addEventListener("submit", async event => {
    event.preventDefault();
    const input = $("chamber-custom-input");
    const val = input?.value.trim() || "";
    if (!val) return;
    await selectChamber(val);
    if (input) input.value = "";
  });

  function itemLabel(item) {
    const p = item.payload || {};
    if (item.item_type === "image") return (p.vault || "ARCHIVE") + " // PLATE #" + (p.imageNumber || item.item_key);
    if (item.item_type === "clip") return (p.vault || "ARCHIVE") + " // " + (p.filename || item.item_key);
    return p.title || item.item_key;
  }

  function mediaNode(item) {
    const p = item.payload || {};
    if (item.item_type === "image" && VAULT_KEYS.includes(p.vault) && Number.isInteger(Number(p.imageNumber))) {
      const img = document.createElement("img");
      img.src = "/gallery/" + encodeURIComponent(p.vault) + "/" + Number(p.imageNumber) + ".jpg";
      img.alt = itemLabel(item);
      img.loading = "lazy";
      img.onerror = () => img.remove();
      return img;
    }
    if (item.item_type === "clip" && VAULT_KEYS.includes(p.vault) && p.filename) {
      const video = document.createElement("video");
      video.src = "/gallery/" + encodeURIComponent(p.vault) + "/Clips/" + encodeURIComponent(p.filename);
      video.controls = true;
      video.preload = "metadata";
      video.playsInline = true;
      return video;
    }
    const preview = document.createElement("div");
    preview.className = "relic-text-preview";
    preview.textContent = (item.item_type === "oracle_response" ? "☽ ORACLE FRAGMENT" : "✥ STORY FRAGMENT") + "\n\n" + String(p.excerpt || "").slice(0, 180);
    return preview;
  }

  async function migrateLegacy() {
    const migrationKey = "nether-grimoire-migrated-v1:" + encodeURIComponent(String(library?.member?.signet || "unknown"));
    try { if (localStorage.getItem(migrationKey) === "yes") return; } catch {}
    const legacy = localLegacyItems();
    for (const path of legacy) {
      const match = String(path).match(/(?:^|\/)gallery\/([A-Za-z]+)\/(\d+)\.jpg(?:$|\?)/i);
      if (!match) continue;
      const vault = VAULT_KEYS.find(v => v.toLowerCase() === match[1].toLowerCase());
      if (!vault) continue;
      await api("save", { itemType: "image", itemKey: vault + ":" + Number(match[2]), payload: { vault, imageNumber: Number(match[2]) } });
    }
    let localClips = [];
    try { localClips = JSON.parse(localStorage.getItem("grimoire-clips") || "[]"); } catch {}
    for (const clip of localClips) {
      if (VAULT_KEYS.includes(clip?.vault) && typeof clip.filename === "string") {
        await api("save", { itemType: "clip", itemKey: clip.vault + ":" + clip.filename, payload: { vault: clip.vault, filename: clip.filename } });
      }
    }
    let oracleHistory = [];
    try { oracleHistory = JSON.parse(localStorage.getItem("oracle-chat-history") || "[]"); } catch {}
    for (let index = 0; index < oracleHistory.length; index++) {
      const message = oracleHistory[index];
      if (!message?.saved) continue;
      const type = message.libraryType === "story" ? "story" : "oracle_response";
      const key = message.libraryKey || (type + ":" + (message.id || index));
      await api("save", {
        itemType: type,
        itemKey: key,
        payload: {
          title: String(message.storyChapter?.title || message.rawText || message.text || "Oracle fragment").slice(0, 180),
          excerpt: String(message.storyChapter?.content || message.rawText || message.text || "").slice(0, 1000),
          source: message.storyId || "Oracle",
          chapter: message.chapterId || ""
        }
      });
    }
    try { localStorage.setItem(migrationKey, "yes"); } catch {}
  }

  function renderItemGrid(targetId, items) {
    const grid = $(targetId);
    if (!grid) return;
    grid.replaceChildren();
    if (!items.length) {
      const empty = document.createElement("p");
      empty.className = "empty-state";
      empty.textContent = "No relics found here yet. Visit Floor 2's 10 Gallery Corridors and bind a relic to begin.";
      grid.append(empty);
      return;
    }
    items.forEach(item => {
      const card = document.createElement("article");
      card.className = "relic-card";
      card.append(mediaNode(item));
      const label = document.createElement("span");
      label.textContent = itemLabel(item);
      card.append(label);
      const date = document.createElement("small");
      date.textContent = "BOUND " + formatDate(item.created_at);
      card.append(date);

      if (targetId === "all-relics") {
        const actions = document.createElement("div");
        actions.className = "relic-actions";
        const select = document.createElement("select");
        select.setAttribute("aria-label", "Add relic to collection");
        const placeholder = document.createElement("option");
        placeholder.value = "";
        placeholder.textContent = "ADD TO COLLECTION";
        select.append(placeholder);
        (library.collections || []).forEach(collection => {
          const option = document.createElement("option");
          option.value = collection.id;
          option.textContent = collection.name;
          select.append(option);
        });
        select.addEventListener("change", async () => {
          if (!select.value) return;
          try {
            await api("add_to_collection", { collectionId: select.value, savedItemId: item.id });
            await refreshLibrary(false);
            showMessage("Relic added to collection.");
          } catch (error) {
            showMessage(error.message, true);
          }
          select.value = "";
        });

        const remove = document.createElement("button");
        remove.type = "button";
        remove.textContent = "UNBIND";
        let armed = false;
        remove.addEventListener("click", async () => {
          if (!armed) {
            armed = true;
            remove.textContent = "CONFIRM UNBIND?";
            setTimeout(() => { if (armed) { armed = false; remove.textContent = "UNBIND"; } }, 3500);
            return;
          }
          remove.disabled = true;
          try {
            await api("unsave", { itemType: item.item_type, itemKey: item.item_key });
            await refreshLibrary(false);
            showMessage("Relic unbound from Grimoire.");
          } catch (error) {
            showMessage(error.message, true);
            remove.disabled = false;
          }
        });
        actions.append(select, remove);
        card.append(actions);
      }
      grid.append(card);
    });
  }

  function filteredItems() {
    const type = $("filter-type")?.value || "all";
    const vault = $("filter-vault")?.value || "all";
    const term = ($("filter-search")?.value || "").trim().toLowerCase();
    return (library.savedItems || []).filter(item => {
      const p = item.payload || {};
      if (type === "recent") {
        const recentKeys = new Set((library.activity || []).filter(event => event.action === "viewed").map(event => event.item_key));
        if (!recentKeys.has(item.item_key)) return false;
      } else if (type !== "all" && item.item_type !== type) return false;
      if (vault !== "all" && p.vault !== vault) return false;
      return !term || itemLabel(item).toLowerCase().includes(term) || item.item_key.toLowerCase().includes(term);
    });
  }

  function renderCollections() {
    const list = $("collections-list");
    if (!list) return;
    list.replaceChildren();
    const items = library.savedItems || [];
    const relations = library.collectionItems || [];
    $("profile-collection-count").textContent = String((library.collections || []).length);

    if (!library.collections?.length) {
      const empty = document.createElement("p");
      empty.className = "empty-state";
      empty.textContent = "No personal collections created yet.";
      list.append(empty);
      return;
    }

    library.collections.forEach(collection => {
      const wrap = document.createElement("section");
      wrap.className = "collection-card";
      const header = document.createElement("div");
      header.className = "collection-card-heading";
      const name = document.createElement("h3");
      name.textContent = collection.name;
      const count = relations.filter(link => link.collection_id === collection.id).length;
      const meta = document.createElement("span");
      meta.textContent = count + " RELICS";
      header.append(name, meta);

      const controls = document.createElement("div");
      controls.className = "collection-controls";

      const rename = document.createElement("button");
      rename.type = "button";
      rename.textContent = "RENAME";
      rename.addEventListener("click", () => {
        if (header.querySelector(".inline-rename-form")) return;
        const form = document.createElement("form");
        form.className = "inline-rename-form";
        const input = document.createElement("input");
        input.value = collection.name;
        input.maxLength = 60;
        input.setAttribute("aria-label", "New collection name");
        const save = document.createElement("button");
        save.type = "submit";
        save.textContent = "SAVE";
        const cancel = document.createElement("button");
        cancel.type = "button";
        cancel.textContent = "CANCEL";
        cancel.addEventListener("click", () => form.remove());
        form.addEventListener("submit", async ev => {
          ev.preventDefault();
          const next = input.value.trim();
          if (!next || next === collection.name) { form.remove(); return; }
          try {
            await api("rename_collection", { collectionId: collection.id, name: next });
            await refreshLibrary(false);
            showMessage("Collection renamed.");
          } catch (error) {
            showMessage(error.message, true);
          }
        });
        form.append(input, save, cancel);
        header.append(form);
        input.focus();
      });

      const remove = document.createElement("button");
      remove.type = "button";
      remove.textContent = "DELETE";
      let armedDelete = false;
      remove.addEventListener("click", async () => {
        if (!armedDelete) {
          armedDelete = true;
          remove.textContent = "CONFIRM DELETE?";
          setTimeout(() => { if (armedDelete) { armedDelete = false; remove.textContent = "DELETE"; } }, 3500);
          return;
        }
        try {
          await api("delete_collection", { collectionId: collection.id });
          await refreshLibrary(false);
          showMessage("Collection removed.");
        } catch (error) {
          showMessage(error.message, true);
        }
      });

      controls.append(rename, remove);
      header.append(controls);
      wrap.append(header);

      const contents = document.createElement("div");
      contents.className = "collection-relic-list";
      relations.filter(link => link.collection_id === collection.id).forEach(link => {
        const item = items.find(entry => entry.id === link.saved_item_id);
        if (!item) return;
        const chip = document.createElement("div");
        chip.className = "collection-relic-chip";
        const title = document.createElement("span");
        title.textContent = itemLabel(item);
        const unbind = document.createElement("button");
        unbind.type = "button";
        unbind.textContent = "REMOVE";
        unbind.addEventListener("click", async () => {
          try {
            await api("remove_from_collection", { collectionId: collection.id, savedItemId: item.id });
            await refreshLibrary(false);
          } catch (error) {
            showMessage(error.message, true);
          }
        });
        chip.append(title, unbind);
        contents.append(chip);
      });

      if (!contents.children.length) {
        const empty = document.createElement("p");
        empty.className = "empty-state";
        empty.textContent = "This collection is empty. Add relics from Saved Relics.";
        contents.append(empty);
      }
      wrap.append(contents);
      list.append(wrap);
    });
  }

  function renderActivity() {
    const list = $("activity-list");
    if (!list) return;
    list.replaceChildren();
    if (!library.activity?.length) {
      const p = document.createElement("p");
      p.className = "empty-state";
      p.textContent = "Your activity record will appear here as you explore.";
      list.append(p);
      return;
    }
    library.activity.forEach(event => {
      const row = document.createElement("div");
      row.className = "activity-entry";
      const action = document.createElement("strong");
      action.textContent = String(event.action).replaceAll("_", " ").toUpperCase();
      const detail = document.createElement("span");
      detail.textContent = event.payload?.name || event.item_key || "REALM ACTIVITY";
      const date = document.createElement("time");
      date.textContent = formatDate(event.created_at);
      row.append(action, detail, date);
      list.append(row);
    });
  }

  function renderAll() {
    const items = library.savedItems || [];
    $("profile-relic-count").textContent = String(items.length);
    renderItemGrid("overview-relics", items.slice(0, 6));
    renderItemGrid("all-relics", filteredItems());
    renderCollections();
    renderActivity();
    $("profile-signet").textContent = library.member.displayName || library.member.signet;
    $("profile-status").textContent = "YOUR SIGNET IS AUTHENTICATED";
    $("profile-joined").textContent = formatDate(library.member.joinedAt);
    $("history-signet").textContent = library.member.signet;
    $("history-joined").textContent = formatDate(library.member.joinedAt);
    $("history-seen").textContent = formatDate(library.member.lastSeenAt);
    $("history-status").textContent = library.member.status || "Active";
  }

  async function refreshLibrary(migrate = false) {
    library = await api("", {}, "GET");
    if (migrate) {
      await migrateLegacy();
      library = await api("", {}, "GET");
    }
    renderAll();
  }

  ["filter-type", "filter-vault", "filter-search"].forEach(id =>
    $(id)?.addEventListener("input", () => {
      if (library) renderItemGrid("all-relics", filteredItems());
    })
  );

  $("collection-form")?.addEventListener("submit", async event => {
    event.preventDefault();
    const input = $("collection-name");
    const name = input.value.trim();
    if (!name) return;
    try {
      await api("create_collection", { name });
      input.value = "";
      await refreshLibrary(false);
      showMessage("Your new collection has been created.");
    } catch (error) {
      showMessage(error.message, true);
    }
  });

  document.addEventListener("netherworld:identity-ready", event => {
    renderIdentityStanding(event.detail);
  });

  renderIdentityStanding(window.NetherWorldIdentity);

  try {
    await refreshLibrary(true);
    $("profile-note").textContent = "Your Grimoire, Chamber, and Shrine Cards are synced to your signet.";
    $("profile-note").classList.remove("error");
  } catch (error) {
    $("profile-signet").textContent = localStorage.getItem("user-signet") || "UNBOUND SOUL";
    $("profile-status").textContent = error.message;
    $("profile-note").textContent = "Bind or restore your signet from the 3D Castle Entrance to access your private Grimoire & Chamber.";
    $("profile-note").classList.add("error");
    ["overview-relics", "all-relics", "collections-list", "activity-list"].forEach(id => {
      const el = $(id);
      if (el) {
        el.replaceChildren();
        const p = document.createElement("p");
        p.className = "empty-state";
        p.textContent = "Signet authentication is required to load private archive data.";
        el.append(p);
      }
    });
  }
});
