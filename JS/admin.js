import { VAULT_KEYS, GALLERY_VAULTS, ADMIN_ASSIGNABLE_RANKS } from "/lib/realm-rules.mjs";

document.addEventListener("DOMContentLoaded", () => {
  document.getElementById("admin-logout-btn")?.addEventListener("click", async () => {
    try {
      await fetch("/api/admin/auth", { method: "DELETE", credentials: "same-origin" });
    } finally {
      window.location.href = "/HTML/index.html";
    }
  });


  const metricsContainer = document.getElementById("metrics-container");
  const healthStatus = document.getElementById("bot-health-status");
  const broadcastInput = document.getElementById("broadcast-input");
  const broadcastBtn = document.getElementById("broadcast-btn");
  const broadcastStatus = document.getElementById("broadcast-status");
  const ledgerList = document.getElementById("admin-ledger-list");
  const effectSelect = document.getElementById("special-effect-select");
  const effectBtn = document.getElementById("apply-effect-btn");
  const effectStatus = document.getElementById("effect-status");
  const hallOfFameFields = document.getElementById("hall-of-fame-fields");
  const portalClipFields = document.getElementById("portal-clip-fields");
  const gallerySelectionBtn = document.getElementById("save-gallery-selection-btn");
  const gallerySelectionStatus = document.getElementById("gallery-selection-status");
  const featuredCollectionsInput = document.getElementById("featured-collections-json");
  const saveFeaturedCollectionsBtn = document.getElementById("save-featured-collections-btn");
  const featuredCollectionsStatus = document.getElementById("featured-collections-status");
  const communityLedger = document.getElementById("community-ledger");
  const authGate = document.getElementById("admin-auth-gate");
  const authForm = document.getElementById("admin-auth-form");
  const authCode = document.getElementById("admin-auth-code");
  const authSubmit = document.getElementById("admin-auth-submit");
  const authStatus = document.getElementById("admin-auth-status");
  const previewEnterBtn = document.getElementById("admin-preview-enter-btn");

  function showAuthGate(message = "") {
    if (authGate) authGate.hidden = false;
    if (authStatus) {
      authStatus.textContent = message;
      authStatus.classList.remove("success");
    }
    authCode?.focus();
  }

  function hideAuthGate() {
    if (authGate) authGate.hidden = true;
    if (authStatus) {
      authStatus.textContent = "";
      authStatus.classList.add("success");
    }
  }

  const folders = [...VAULT_KEYS];
  let latestMetrics = null;

  function setStatus(element, message, success = true) {
    if (!element) return;
    element.textContent = message;
    element.style.color = success ? "#4CAF50" : "#ff6666";
  }

  async function api(url, options = {}) {
    const response = await fetch(url, {
      ...options,
      headers: {
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...(options.headers || {})
      },
      credentials: "same-origin"
    });
    const data = await response.json().catch(() => ({}));
    if (response.status === 401) {
      showAuthGate("SESSION EXPIRED OR NOT AUTHENTICATED.");
      throw new Error("Admin session expired.");
    }
    if (!response.ok) throw new Error(data.error || "Request failed.");
    return data;
  }

  async function verifyAdmin() {
    try {
      const response = await fetch("/api/admin/auth", { method: "GET", credentials: "same-origin", cache: "no-store" });
      const data = await response.json().catch(() => ({}));
      if (previewEnterBtn) previewEnterBtn.hidden = !Boolean(data.previewMode);
      if (!response.ok) return false;
      return Boolean(data.authenticated);
    } catch {
      return false;
    }
  }

  async function authenticateAdmin(previewEnter = false) {
    const code = authCode?.value || "";
    if (!previewEnter && !code) {
      if (authStatus) authStatus.textContent = "ENTER THE SECRET INCANTATION.";
      return false;
    }
    if (authSubmit) authSubmit.disabled = true;
    if (previewEnterBtn) previewEnterBtn.disabled = true;
    if (authStatus) authStatus.textContent = "VERIFYING EMPEROR SESSION...";
    try {
      const response = await fetch("/api/admin/auth", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(previewEnter ? { previewEnter: true } : { code })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.success) throw new Error(data.error || "ACCESS DENIED.");
      if (authCode) authCode.value = "";
      hideAuthGate();
      return true;
    } catch (error) {
      if (authStatus) authStatus.textContent = error.message || "ACCESS DENIED.";
      if (authCode) authCode.value = "";
      return false;
    } finally {
      if (authSubmit) authSubmit.disabled = false;
      if (previewEnterBtn) previewEnterBtn.disabled = false;
    }
  }

  authForm?.addEventListener("submit", async event => {
    event.preventDefault();
    if (await authenticateAdmin(false)) await startDashboard();
  });

  previewEnterBtn?.addEventListener("click", async () => {
    if (await authenticateAdmin(true)) await startDashboard();
  });

  function renderMetrics(data) {
    if (!metricsContainer) return;
    metricsContainer.replaceChildren();
    const vaults = Array.isArray(data?.vaults) ? data.vaults : [];
    if (!vaults.length) {
      const empty = document.createElement("div");
      empty.className = "moderation-empty";
      empty.textContent = "No persistent vault metrics recorded yet.";
      metricsContainer.appendChild(empty);
      return;
    }
    vaults.forEach(vault => {
      const meta = GALLERY_VAULTS.find(v => v.key === vault.vault);
      const card = document.createElement("div");
      card.className = "metric-card";
      if (meta) card.style.borderColor = meta.color;

      const title = document.createElement("h3");
      title.textContent = meta ? `${meta.numeral} · ${meta.label}` : String(vault.vault || "VAULT").toUpperCase();
      if (meta) title.style.color = meta.accent;

      const views = document.createElement("div");
      views.className = "metric-line";
      views.textContent = `Views: ${Number(vault.views || 0).toLocaleString()}`;

      const clicks = document.createElement("div");
      clicks.className = "metric-line";
      clicks.textContent = `Clicks: ${Number(vault.clicks || 0).toLocaleString()}`;

      const images = document.createElement("div");
      images.className = "metric-line";
      images.textContent = `Images: ${Number(vault.image_count || 0).toLocaleString()}`;

      const clips = document.createElement("div");
      clips.className = "metric-line";
      clips.textContent = `Clips: ${Number(vault.clip_count || 0).toLocaleString()}`;

      card.append(title, views, clicks, images, clips);
      metricsContainer.appendChild(card);
    });
  }

  async function loadMetrics() {
    const data = await api("/api/admin/metrics", { cache: "no-store" });
    renderMetrics(data);
    latestMetrics = data;
    return data;
  }

  function createSelectionLabel(text) {
    const label = document.createElement("label");
    label.textContent = text;
    return label;
  }

  function renderGallerySelections(config, metrics) {
    if (!hallOfFameFields || !portalClipFields) return;
    hallOfFameFields.replaceChildren();
    portalClipFields.replaceChildren();

    const selectedImages = new Set(
      (Array.isArray(config?.hall_of_fame) ? config.hall_of_fame : []).map(item => String(item.vault) + ":" + String(item.imageNumber))
    );
    const selectedClips = new Set(
      (Array.isArray(config?.gallery_portal_clips) ? config.gallery_portal_clips : []).map(item => String(item.vault) + ":" + String(item.filename))
    );
    const metricMap = new Map(
      (Array.isArray(metrics?.vaults) ? metrics.vaults : []).map(item => [item.vault, Number(item.image_count || 0)])
    );

    folders.forEach(vault => {
      const meta = GALLERY_VAULTS.find(v => v.key === vault);
      const labelPrefix = meta ? `${meta.numeral} · ${meta.label}` : vault.toUpperCase();

      const imageWrap = document.createElement("div");
      imageWrap.className = "selection-field";
      const imageLabel = createSelectionLabel(labelPrefix + " IMAGE NUMBERS");
      const imageInput = document.createElement("input");
      imageInput.type = "text";
      imageInput.className = "hall-of-fame-input";
      imageInput.dataset.vault = vault;
      imageInput.placeholder = "e.g. 1, 25, 100";
      imageInput.autocomplete = "off";
      const maxImage = metricMap.get(vault);
      imageLabel.title = maxImage ? "Available images: 1-" + maxImage : "Awaiting media upload";
      imageInput.value = [...selectedImages]
        .filter(key => key.startsWith(vault + ":"))
        .map(key => key.slice(vault.length + 1))
        .join(", ");
      imageWrap.append(imageLabel, imageInput);
      hallOfFameFields.appendChild(imageWrap);

      const clipWrap = document.createElement("div");
      clipWrap.className = "selection-field";
      const clipLabel = createSelectionLabel(labelPrefix + " CLIPS");
      const clipSelect = document.createElement("select");
      clipSelect.className = "portal-clip-select";
      clipSelect.dataset.vault = vault;
      clipSelect.multiple = true;
      clipSelect.size = 3;

      const clips = Array.isArray(window.ArchiveClips?.[vault]) ? window.ArchiveClips[vault] : [];
      clips.forEach(filename => {
        const option = document.createElement("option");
        option.value = filename;
        option.textContent = filename;
        option.selected = selectedClips.has(vault + ":" + filename);
        clipSelect.appendChild(option);
      });
      if (!clips.length) {
        const option = document.createElement("option");
        option.disabled = true;
        option.textContent = "Awaiting clips in /gallery/" + vault + "/Clips";
        clipSelect.appendChild(option);
      }
      clipWrap.append(clipLabel, clipSelect);
      portalClipFields.appendChild(clipWrap);
    });
  }

  function collectGallerySelections() {
    const hallOfFame = [];
    document.querySelectorAll(".hall-of-fame-input").forEach(input => {
      const vault = input.dataset.vault;
      const numbers = input.value.split(",").map(value => Number(value.trim())).filter(Number.isInteger);
      numbers.forEach(imageNumber => {
        if (imageNumber > 0) hallOfFame.push({ vault, imageNumber });
      });
    });

    const galleryPortalClips = [];
    document.querySelectorAll(".portal-clip-select").forEach(select => {
      const vault = select.dataset.vault;
      [...select.selectedOptions].forEach(option => {
        if (!option.disabled && option.value) galleryPortalClips.push({ vault, filename: option.value });
      });
    });

    return { hallOfFame, galleryPortalClips };
  }

  async function saveGallerySelections() {
    const selections = collectGallerySelections();
    const uniqueImages = new Map();
    selections.hallOfFame.forEach(item => uniqueImages.set(item.vault + ":" + item.imageNumber, item));

    const uniqueClips = new Map();
    selections.galleryPortalClips.forEach(item => uniqueClips.set(item.vault + ":" + item.filename, item));

    const hallOfFame = [...uniqueImages.values()];
    const galleryPortalClips = [...uniqueClips.values()];

    const imageCounts = new Map(
      (Array.isArray(latestMetrics?.vaults) ? latestMetrics.vaults : []).map(item => [item.vault, Number(item.image_count || 0)])
    );
    for (const item of hallOfFame) {
      const maxImage = imageCounts.get(item.vault);
      if (maxImage && item.imageNumber > maxImage) {
        throw new Error(item.vault + " has only " + maxImage + " images.");
      }
    }

    await api("/api/admin/config", {
      method: "PATCH",
      body: JSON.stringify({ hallOfFame, galleryPortalClips })
    });
    setStatus(gallerySelectionStatus, "GALLERY SELECTIONS SAVED ACROSS ALL 10 VAULTS.");
  }

  async function loadConfig() {
    const data = await api("/api/admin/config", { cache: "no-store" });
    const config = data.config || {};
    renderGallerySelections(config, latestMetrics);
    if (featuredCollectionsInput) featuredCollectionsInput.value = JSON.stringify(config.featured_collections || [], null, 2);
    return config;
  }

  async function checkBotHealth() {
    if (!healthStatus) return;
    healthStatus.textContent = "Diagnosing bot connection...";
    healthStatus.style.color = "#aaa";
    try {
      const response = await fetch("/api/telegram", { cache: "no-store" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.ok) throw new Error(data.error || "Telegram health check failed.");
      if (data.configured === false) {
        healthStatus.textContent = "Telegram bot relay not configured (optional in local mode).";
        healthStatus.style.color = "#d4af37";
        return;
      }
      const botName = data.bot?.username ? `@${data.bot.username}` : data.bot?.name || "Telegram bot";
      const groupState = data.group
        ? (data.group.reachable ? " · Realm destination reachable" : " · Realm destination not reachable")
        : " · No group destination configured";
      healthStatus.textContent = `✅ ${botName} connected${groupState}.`;
      healthStatus.style.color = "#4CAF50";
    } catch (error) {
      healthStatus.textContent = `⚠️ ${error.message}`;
      healthStatus.style.color = "#ff9966";
    }
  }

  broadcastBtn?.addEventListener("click", async () => {
    const message = broadcastInput?.value.trim() || "";
    if (!message) return setStatus(broadcastStatus, "ENTER AN ANNOUNCEMENT FIRST.", false);
    if (message.length > 4000) return setStatus(broadcastStatus, "ANNOUNCEMENT IS TOO LONG.", false);

    broadcastBtn.disabled = true;
    setStatus(broadcastStatus, "TRANSMITTING DECREE...");
    try {
      await api("/api/admin/broadcast", {
        method: "POST",
        body: JSON.stringify({ message })
      });
      broadcastInput.value = "";
      setStatus(broadcastStatus, "✅ DECREE BROADCAST TO THE REALM.");
      document.dispatchEvent(new CustomEvent("netherworld:announce-local", { detail: { message, voice_line: message } }));
    } catch (error) {
      setStatus(broadcastStatus, `⚠️ ${error.message}`, false);
    } finally {
      broadcastBtn.disabled = false;
    }
  });

  function createButton(label, action, danger = false) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `moderation-btn${danger ? " danger" : ""}`;
    button.textContent = label;
    button.addEventListener("click", action);
    return button;
  }

  async function applyModeration(memberId, action, reason = "") {
    await api("/api/admin/moderation", {
      method: "PATCH",
      body: JSON.stringify({ memberId, action, reason })
    });
    await loadLedger();
  }

  async function loadLedger() {
    if (!ledgerList) return;
    const data = await api("/api/admin/moderation", { cache: "no-store" });
    const members = Array.isArray(data.members) ? data.members : [];
    ledgerList.replaceChildren();
    if (!members.length) {
      const empty = document.createElement("div");
      empty.className = "moderation-empty";
      empty.textContent = "No persistent souls recorded yet.";
      ledgerList.appendChild(empty);
      return;
    }
    members.forEach(member => {
      const row = document.createElement("div");
      row.className = "moderation-row";
      const info = document.createElement("div");
      info.className = "moderation-info";
      const name = document.createElement("strong");
      name.textContent = String(member.display_name || member.signet || "SOUL").toUpperCase();
      const state = document.createElement("span");
      state.textContent = [member.status || "active", member.is_flagged ? "FLAGGED" : "", member.is_banned ? "BANNED" : ""].filter(Boolean).join(" · ");
      const joined = document.createElement("span");
      joined.textContent = member.joined_at ? `Joined: ${new Date(member.joined_at).toLocaleString()}` : "";
      info.append(name, state, joined);

      const actions = document.createElement("div");
      actions.className = "moderation-actions";
      actions.appendChild(createButton(member.is_flagged ? "UNFLAG" : "FLAG", () => applyModeration(member.id, member.is_flagged ? "unflag" : "flag")));
      actions.appendChild(createButton(member.is_banned ? "UNBAN" : "BAN", () => applyModeration(member.id, member.is_banned ? "unban" : "ban"), true));
      row.append(info, actions);
      ledgerList.appendChild(row);
    });
  }

  gallerySelectionBtn?.addEventListener("click", async () => {
    gallerySelectionBtn.disabled = true;
    setStatus(gallerySelectionStatus, "SAVING GALLERY SELECTIONS...");
    try {
      await saveGallerySelections();
    } catch (error) {
      setStatus(gallerySelectionStatus, "⚠️ " + error.message, false);
    } finally {
      gallerySelectionBtn.disabled = false;
    }
  });

  saveFeaturedCollectionsBtn?.addEventListener("click", async () => {
    saveFeaturedCollectionsBtn.disabled = true;
    try {
      let featuredCollections;
      try { featuredCollections = JSON.parse(featuredCollectionsInput?.value || "[]"); }
      catch { throw new Error("Featured collections must be valid JSON."); }
      await api("/api/admin/config", { method: "PATCH", body: JSON.stringify({ featuredCollections }) });
      setStatus(featuredCollectionsStatus, "FEATURED COLLECTIONS SAVED.");
    } catch (error) {
      setStatus(featuredCollectionsStatus, "⚠️ " + error.message, false);
    } finally {
      saveFeaturedCollectionsBtn.disabled = false;
    }
  });

  effectBtn?.addEventListener("click", async () => {
    const effect = effectSelect?.value || "none";
    effectBtn.disabled = true;
    setStatus(effectStatus, "APPLYING REALM EFFECT...");
    try {
      await api("/api/admin/config", {
        method: "PATCH",
        body: JSON.stringify({ specialEffects: { active: effect } })
      });
      setStatus(effectStatus, `SPECIAL EFFECT: ${effect.toUpperCase()}`);
    } catch (error) {
      setStatus(effectStatus, `⚠️ ${error.message}`, false);
    } finally {
      effectBtn.disabled = false;
    }
  });

  async function loadEffectConfig() {
    if (!effectSelect) return;
    const data = await api("/api/admin/config", { cache: "no-store" });
    effectSelect.value = data.config?.special_effects?.active || "none";
  }

  async function loadCommunity() {
    if (!communityLedger) return;
    const data = await api("/api/admin/community", { cache: "no-store" });
    communityLedger.replaceChildren();
    const contacts = Array.isArray(data.contacts) ? data.contacts : [];
    const whispers = Array.isArray(data.whispers) ? data.whispers : [];
    const heading = document.createElement("p");
    heading.textContent = "CONTACTS: " + contacts.length + " · WHISPERS: " + whispers.length;
    communityLedger.appendChild(heading);

    const renderItem = (item, type) => {
      const row = document.createElement("div");
      row.className = "moderation-row";
      const info = document.createElement("div");
      info.className = "moderation-info";
      const title = document.createElement("strong");
      title.textContent = type === "contact"
        ? (String(item.signet || "SOUL") + " · " + String(item.urgency || "STANDARD"))
        : String(item.display_name || "Anonymous Soul");
      const body = document.createElement("span");
      body.textContent = String(item.message || "").slice(0, 240);
      const meta = document.createElement("span");
      meta.textContent = new Date(item.created_at).toLocaleString() + " · " + String(item.status || "");
      info.append(title, body, meta);

      const actions = document.createElement("div");
      actions.className = "moderation-actions";
      const statuses = type === "contact" ? ["new", "reviewed", "resolved", "hidden"] : ["pending", "published", "flagged", "hidden"];
      statuses.forEach(status =>
        actions.appendChild(
          createButton(
            status.toUpperCase(),
            async () => {
              try {
                await api("/api/admin/community", { method: "PATCH", body: JSON.stringify({ type, id: item.id, status }) });
                await loadCommunity();
              } catch (error) {
                window.NetherUI?.toast(error.message || "Moderation failed.", "error");
              }
            },
            status === "hidden" || status === "flagged"
          )
        )
      );
      row.append(info, actions);
      return row;
    };
    contacts.forEach(item => communityLedger.appendChild(renderItem(item, "contact")));
    whispers.forEach(item => communityLedger.appendChild(renderItem(item, "whisper")));
  }

  let dashboardStarted = false;
  async function startDashboard() {
    if (dashboardStarted) return;
    dashboardStarted = true;
    try {
      const [, config] = await Promise.all([
        loadMetrics(),
        loadConfig(),
        loadLedger(),
        loadEffectConfig(),
        checkBotHealth(),
        loadCommunity()
      ]);
      renderGallerySelections(config, latestMetrics);
    } catch (error) {
      console.error(error);
      dashboardStarted = false;
    }
  }

  (async () => {
    if (await verifyAdmin()) {
      hideAuthGate();
      await startDashboard();
    } else {
      showAuthGate("AUTHENTICATION REQUIRED.");
    }
  })();
});
