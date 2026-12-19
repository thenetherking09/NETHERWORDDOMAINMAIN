import { VAULT_KEYS, RANK_META, normalizeVaultKey } from "/lib/realm-rules.mjs";
import { resolveStoryVisualFrames } from "/lib/oracle-story-3d.mjs";

document.addEventListener("DOMContentLoaded", () => {
  const oracleStage = document.getElementById("oracle-stage");
  const heroGreeting = document.getElementById("hero-greeting");
  const chatContainer = document.getElementById("chat-container");
  const chatLog = document.getElementById("chat-log");
  const promptBox = document.getElementById("prompt-box");
  const sendBtn = document.getElementById("send-btn");
  const attachBtn = document.getElementById("attach-btn");
  const fileUpload = document.getElementById("oracle-file-upload");
  const modeSelect = document.getElementById("portal-mode-select");

  let pendingImageBase64 = null;
  let currentChamber = "oracle";
  let currentIdentity = window.NetherWorldIdentity || null;
  let chatHistory = loadHistory();

  function notify(message, type = "info") {
    if (window.NetherUI?.toast) window.NetherUI.toast(message, type);
  }

  const stageFocusBtn = document.getElementById("stage-focus-btn");
  stageFocusBtn?.addEventListener("click", () => {
    const focused = document.body.classList.toggle("stage-focus");
    stageFocusBtn.classList.toggle("active", focused);
    stageFocusBtn.textContent = focused ? "💬 SHOW ORACLE CHAT" : "👁 3D STAGE FOCUS";
  });

  const oracleVoiceButton = document.createElement("button");
  oracleVoiceButton.type = "button";
  oracleVoiceButton.id = "oracle-voice-btn";
  oracleVoiceButton.className = "pill-action interactive";
  oracleVoiceButton.textContent = "☽ READ ALOUD";
  oracleVoiceButton.setAttribute("aria-label", "Read the latest Oracle response aloud");
  const voiceHost = document.querySelector("#top-nav .top-actions");
  (voiceHost || document.getElementById("oracle-stage") || document.body).appendChild(oracleVoiceButton);
  oracleVoiceButton.disabled = true;
  oracleVoiceButton.textContent = "VOICE CHECKING…";

  oracleVoiceButton.addEventListener("click", () => {
    if (!("speechSynthesis" in window)) {
      oracleVoiceButton.textContent = "VOICE UNSUPPORTED";
      return;
    }
    const latest = [...chatHistory].reverse().find(m => m.sender === "oracle" && m.text);
    if (!latest) {
      oracleVoiceButton.textContent = "NO VISION TO SPEAK";
      return;
    }
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(String(latest.text));
    u.rate = 0.82;
    u.pitch = 0.72;
    u.volume = 0.9;
    u.onstart = () => { oracleVoiceButton.textContent = "☽ ORACLE SPEAKS…"; };
    u.onend = () => { oracleVoiceButton.textContent = "☽ READ ALOUD"; };
    speechSynthesis.speak(u);
    window.NetherWorldState?.event("oracle_voice", { length: String(latest.text).length });
  });

  function renderRankStrip(identity) {
    currentIdentity = identity || currentIdentity;
    const labelEl = document.getElementById("oracle-rank-label");
    const chipsEl = document.getElementById("oracle-chamber-chips");
    const rank = currentIdentity?.rank || "Commoner";
    const meta = RANK_META[rank] || RANK_META.Commoner;
    const perms = Array.isArray(currentIdentity?.permissions) ? currentIdentity.permissions : [];

    if (labelEl) {
      if (!currentIdentity) {
        labelEl.textContent = "ORACLE WING · UNBOUND SOUL (COMMONER STANDING)";
      } else {
        const name = currentIdentity.displayName || currentIdentity.signet;
        labelEl.textContent = `${meta.badge} RECOGNIZED: ${rank.toUpperCase()} ${String(name).toUpperCase()} · CHAMBER: ${String(currentIdentity.chamber || "Unchosen Chamber").toUpperCase()}`;
      }
    }

    if (chipsEl) {
      const chamberDefs = [
        { id: "oracle", label: "Oracle Chat", perm: null },
        { id: "vision_chamber", label: "Vision Chamber", perm: "oracle.vision_chamber" },
        { id: "memory_vault", label: "Memory Vault", perm: "oracle.memory_vault" },
        { id: "deep_archive", label: "Deep Archive", perm: "oracle.deep_archive" },
        { id: "creation_chamber", label: "Creation Chamber", perm: "oracle.creation_chamber" }
      ];
      chipsEl.replaceChildren();
      chamberDefs.forEach(ch => {
        const unlocked = !ch.perm || perms.includes(ch.perm);
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "oracle-chamber-chip" + (unlocked ? "" : " locked") + (currentChamber === ch.id ? " active" : "");
        btn.textContent = (unlocked ? "" : "🔒 ") + ch.label;
        btn.title = unlocked ? `Enter ${ch.label}` : `Requires Royal Registry privilege: ${ch.perm}`;
        btn.addEventListener("click", () => {
          if (!unlocked) {
            commitToChatLog("system", `🔒 The ${ch.label} awaits Royal Registry authorization (${ch.perm}).`);
            notify(`${ch.label} is sealed by the Royal Registry.`, "error");
            return;
          }
          currentChamber = ch.id;
          renderRankStrip(currentIdentity);
          commitToChatLog("system", `☽ The Oracle now attends you inside the ${ch.label.toUpperCase()}.`);
        });
        chipsEl.appendChild(btn);
      });
    }
  }

  function loadHistory() {
    try {
      const data = JSON.parse(localStorage.getItem("oracle-chat-history")) || [];
      return Array.isArray(data) ? data.slice(-40).map(message => ({ ...message, id: message.id || crypto.randomUUID() })) : [];
    } catch {
      return [];
    }
  }

  function persistHistory() {
    const compact = chatHistory.slice(-40).map(message => ({
      ...message,
      imageBase64: message.imageBase64 && message.imageBase64.length < 800000 ? message.imageBase64 : null
    }));
    try {
      localStorage.setItem("oracle-chat-history", JSON.stringify(compact));
    } catch {
      try { localStorage.removeItem("oracle-chat-history"); } catch {}
    }
  }

  function getVisitorKey() {
    try {
      let key = localStorage.getItem("nether-visitor-key");
      if (!key) {
        key = crypto.randomUUID();
        localStorage.setItem("nether-visitor-key", key);
      }
      return key;
    } catch {
      return "session-" + crypto.randomUUID();
    }
  }

  function postEvent(eventType, extra = {}) {
    window.NetherWorldState?.event(eventType, extra);
    return fetch("/api/events", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ eventType, visitorKey: getVisitorKey(), ...extra }),
      keepalive: true
    }).catch(() => {});
  }

  function recordGrimoireActivity(message) {
    if (!message.libraryType || !message.libraryKey) return;
    fetch("/api/member-library", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "record_activity",
        event: message.libraryType === "story" ? "story_opened" : "oracle_response",
        itemType: message.libraryType,
        itemKey: message.libraryKey,
        payload: {
          title: String(message.storyChapter?.title || message.rawText || message.text || "").slice(0, 180),
          source: message.storyId || "Oracle",
          chapter: message.chapterId || ""
        }
      })
    }).catch(() => {});
  }

  function syncStageLayout() {
    const hasMessages = chatHistory.length > 0;
    heroGreeting?.classList.toggle("hidden", hasMessages);
    chatContainer?.classList.toggle("hidden", !hasMessages);
    oracleStage?.classList.toggle("has-messages", hasMessages);
  }

  promptBox?.addEventListener("input", () => {
    promptBox.style.height = "auto";
    promptBox.style.height = `${Math.min(promptBox.scrollHeight, 140)}px`;
  });

  function commitExternalPortalLink(label, url, hint) {
    const wrapper = document.createElement("div");
    const link = document.createElement("a");
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.className = "story-link";
    link.textContent = label + " ↗";
    wrapper.appendChild(link);
    wrapper.appendChild(document.createTextNode(" — " + hint));
    commitNodeToChatLog("system", wrapper, false, null, `${label}: ${hint}`);
  }

  modeSelect?.addEventListener("change", e => {
    const mode = e.target.value;
    if (mode === "rp") {
      commitExternalPortalLink("⚔️ Open Roleplay Oracle Portal", "https://perchance.org/netherking-rp-oracle", "Return here to paste and bind your vision.");
      modeSelect.value = "oracle";
    } else if (mode === "image") {
      commitExternalPortalLink("👁️ Open Image Generator Portal", "https://perchance.org/image-generator-professional", "Save your vision, then tap + to upload here.");
      modeSelect.value = "oracle";
    } else if (mode === "story") {
      currentChamber = "story_archive";
      fetchStoryIndex();
      modeSelect.value = "oracle";
    } else if (mode.startsWith("chamber:")) {
      currentChamber = mode.slice(8);
      renderRankStrip(currentIdentity);
      commitToChatLog("system", "☽ The Oracle attends you in the " + currentChamber.replace(/_/g, " ").toUpperCase() + ". The Royal Registry verifies access when you transmit.");
      modeSelect.value = "oracle";
    }
  });

  async function fetchStoryIndex() {
    try {
      const response = await fetch("/oracle-story/stories/index.json", { cache: "no-store" });
      if (!response.ok) throw new Error("Index missing");
      const data = await response.json();
      const stories = Array.isArray(data.stories) ? data.stories : [];

      const wrapper = document.createElement("div");
      const heading = document.createElement("strong");
      heading.textContent = "📖 Oracle Stories Archive";
      wrapper.appendChild(heading);
      wrapper.appendChild(document.createElement("br"));
      wrapper.appendChild(document.createElement("br"));

      stories.forEach(story => {
        const link = document.createElement("a");
        link.href = "#";
        link.className = "story-link";
        link.textContent = String(story.title || story.id || "Untitled");
        link.addEventListener("click", event => {
          event.preventDefault();
          loadStory(String(story.id || ""));
        });
        wrapper.appendChild(document.createTextNode("• "));
        wrapper.appendChild(link);
        wrapper.appendChild(document.createTextNode(` (${String(story.genre || "unknown")})`));
        wrapper.appendChild(document.createElement("br"));
      });

      commitNodeToChatLog("system", wrapper, false, null, "", {
        type: "story_index",
        stories: stories.map(story => ({
          id: String(story.id || ""),
          title: String(story.title || story.id || "Untitled"),
          genre: String(story.genre || "unknown")
        }))
      });
    } catch {
      loadStory("example");
    }
  }

  async function loadStoryChapter(storyId, chapterId, storyTitle) {
    if (!/^[A-Za-z0-9_-]+$/.test(storyId) || !/^[A-Za-z0-9_-]+$/.test(chapterId)) return;
    try {
      const response = await fetch(`/oracle-story/stories/${encodeURIComponent(storyId)}/${encodeURIComponent(chapterId)}.json`, { cache: "no-store" });
      if (!response.ok) throw new Error("Chapter missing");
      const chapter = await response.json();
      const wrapper = document.createElement("div");
      if (chapter.image) {
        const image = document.createElement("img");
        image.src = `/oracle-story/stories/${encodeURIComponent(storyId)}/${encodeURIComponent(chapter.image)}`;
        image.alt = String(chapter.title || "Oracle story image");
        image.className = "story-image";
        wrapper.appendChild(image);
      }
      const title = document.createElement("h3");
      title.className = "story-title";
      title.textContent = String(chapter.title || "Untitled Chapter");
      const content = document.createElement("p");
      content.className = "story-content";
      content.textContent = String(chapter.content || "");
      wrapper.append(title, content);
      const choices = Array.isArray(chapter.choices) ? chapter.choices.map(choice => ({
        id: String(choice.id || choice.label || "choice"),
        label: String(choice.label || choice.id || "Choice"),
        flag: String(choice.flag || ""),
        next: String(choice.next || "")
      })) : [];
      const imageUrl = chapter.image
        ? `/oracle-story/stories/${encodeURIComponent(storyId)}/${encodeURIComponent(chapter.image)}`
        : "";
      const frames = resolveStoryVisualFrames({
        storyId,
        title: String(chapter.title || storyTitle || storyId),
        content: String(chapter.content || ""),
        imageUrl
      });
      window.__ORACLE_3D__?.showStoryFrames(frames, { title: String(chapter.title || storyId) });

      commitNodeToChatLog("oracle", wrapper, false, null, `${storyTitle || storyId} - ${chapter.title || chapterId}`, {
        type: "story_chapter",
        storyId,
        chapterId: String(chapterId),
        title: String(chapter.title || chapterId),
        content: String(chapter.content || ""),
        imageUrl,
        choices
      });
      postEvent("story_chapter_opened", { storyId, chapterId: String(chapterId) });
    } catch {
      commitToChatLog("system", "⚠️ Could not load the requested story chapter.");
    }
  }

  async function loadStory(storyId) {
    if (!/^[A-Za-z0-9_-]+$/.test(storyId)) {
      commitToChatLog("system", "⚠️ Invalid story identifier.");
      return;
    }
    try {
      const response = await fetch(`/oracle-story/stories/${encodeURIComponent(storyId)}/story.json`, { cache: "no-store" });
      if (!response.ok) throw new Error("Story missing");
      const storyData = await response.json();
      const chapters = Array.isArray(storyData.chapters) ? storyData.chapters : [];
      if (!chapters.length) throw new Error("No chapters");
      await loadStoryChapter(storyId, String(chapters[0]), String(storyData.title || storyId));
    } catch {
      commitToChatLog("system", "⚠️ Could not load the requested story from the archive.");
    }
  }

  function findClipForVault(vault, imageNumber) {
    for (const filename of window.ArchiveClips?.[vault] || []) {
      const match = String(filename).match(/^(\d+)-(\d+)/);
      if (match && imageNumber >= Number(match[1]) && imageNumber <= Number(match[2])) return filename;
    }
    return null;
  }

  function compressImage(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("Unable to read image."));
      reader.onload = event => {
        const img = new Image();
        img.onload = () => {
          const maxWidth = 900;
          const scale = img.width > maxWidth ? maxWidth / img.width : 1;
          const canvas = document.createElement("canvas");
          canvas.width = Math.max(1, Math.round(img.width * scale));
          canvas.height = Math.max(1, Math.round(img.height * scale));
          canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL("image/jpeg", 0.82));
        };
        img.onerror = () => reject(new Error("Invalid image."));
        img.src = event.target.result;
      };
      reader.readAsDataURL(file);
    });
  }

  attachBtn?.addEventListener("click", () => fileUpload?.click());
  fileUpload?.addEventListener("change", async event => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      notify("Only images can be attached to the Oracle.", "error");
      commitToChatLog("system", "⚠️ Only images (PNG, JPG, WebP) can be attached to the Oracle.");
      fileUpload.value = "";
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      notify("File too large. Max 5MB.", "error");
      commitToChatLog("system", "⚠️ Attached image exceeds the 5MB limit.");
      fileUpload.value = "";
      return;
    }
    try {
      attachBtn.textContent = "⏳";
      pendingImageBase64 = await compressImage(file);
      attachBtn.textContent = "✓";
      setTimeout(() => { attachBtn.textContent = "+"; }, 2000);
    } catch (error) {
      pendingImageBase64 = null;
      attachBtn.textContent = "+";
      notify(error.message, "error");
    }
  });

  async function transmitToNetherking(msgObj, buttonEl) {
    if (buttonEl) {
      buttonEl.textContent = "⏳";
      buttonEl.disabled = true;
    }
  
    try {
      let finalFileData = msgObj.imageBase64 || null;
      if (finalFileData) {
        const canvas = document.createElement("canvas");
        canvas.width = 600;
        canvas.height = 900;
        const ctx = canvas.getContext("2d");
        const bgGrad = ctx.createLinearGradient(0, 0, 0, 900);
        bgGrad.addColorStop(0, "#08080c");
        bgGrad.addColorStop(1, "#020203");
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, 600, 900);
        ctx.strokeStyle = "#d4af37";
        ctx.lineWidth = 6;
        ctx.strokeRect(30, 30, 540, 840);
        ctx.strokeStyle = "rgba(158, 11, 15, 0.6)";
        ctx.lineWidth = 2;
        ctx.strokeRect(40, 40, 520, 820);

        const img = new Image();
        img.crossOrigin = "anonymous";
        img.src = finalFileData;
        await new Promise(resolve => { img.onload = resolve; img.onerror = resolve; });
        if (img.naturalWidth) ctx.drawImage(img, 70, 80, 460, 540);

        ctx.fillStyle = "#d4af37";
        ctx.font = "bold 22px serif";
        ctx.textAlign = "center";
        ctx.fillText(`ORACLE VISION // ${userSignet.toUpperCase()}`, 300, 670);
        ctx.fillStyle = "#aaaaaa";
        ctx.font = "16px monospace";
        ctx.fillText("NETHERKING'S HALL", 300, 710);
        ctx.fillStyle = "#9e0b0f";
        ctx.font = "bold 14px serif";
        ctx.fillText("∆ GRIMOIRE RELIC PRESERVED ∆", 300, 780);
        finalFileData = canvas.toDataURL("image/jpeg", 0.9);
      }

      const response = await fetch("/api/telegram", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "oracle_submission",
          user: userSignet,
          details: msgObj.rawText || "Vision Transmitted",
          fileData: finalFileData,
          fileType: finalFileData ? "image/jpeg" : null
        })
      });
      if (!response.ok) throw new Error("Transmission failed");
      if (buttonEl) buttonEl.textContent = "✅";
    } catch {
      if (buttonEl) buttonEl.textContent = "❌";
    } finally {
      if (buttonEl) setTimeout(() => { buttonEl.textContent = "📤 Send"; buttonEl.disabled = false; }, 1800);
    }
  }

  function appendActionButtons(container, message, index) {
    const actions = document.createElement("div");
    actions.className = "message-actions";

    const saveBtn = document.createElement("button");
    saveBtn.type = "button";
    saveBtn.className = "message-action";
    saveBtn.textContent = message.saved ? "🌟 Saved" : "💾 Save";
    saveBtn.addEventListener("click", async () => {
      const target = chatHistory[index];
      const shouldSave = !target.saved;
      saveBtn.disabled = true;
      try {
        const libraryType = target.libraryType === "story" ? "story" : "oracle_response";
        const itemKey = target.libraryKey || (libraryType + ":" + target.id);
        if (shouldSave) {
          const response = await fetch("/api/member-library", {
            method: "POST",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "save",
              itemType: libraryType,
              itemKey,
              payload: {
                title: String(target.storyChapter?.title || target.rawText || target.text || "Oracle fragment").slice(0, 180),
                excerpt: String(target.storyChapter?.content || target.rawText || target.text || "").slice(0, 1000),
                source: target.storyId || "Oracle",
                chapter: target.chapterId || ""
              }
            })
          });
          if (response.ok) target.cloudSaved = true;
          else if (response.status === 401) target.cloudSaved = false;
          else {
            const data = await response.json().catch(() => ({}));
            throw new Error(data.error || "Could not bind this Oracle relic.");
          }
        } else {
          const response = await fetch("/api/member-library", {
            method: "POST",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "unsave", itemType: libraryType, itemKey })
          });
          if (!response.ok && response.status !== 401) throw new Error("Could not unbind this Oracle relic.");
          target.cloudSaved = response.ok;
        }
        target.saved = shouldSave;
        persistHistory();
        renderHistory();
        renderRelics();
        notify(shouldSave ? "Saved to your Chamber of Souls." : "Unbound from your Grimoire.", "success");
      } catch (error) {
        notify(error.message || "The Oracle relic could not be saved.", "error");
      } finally {
        saveBtn.disabled = false;
      }
    });

    const sendBtnLocal = document.createElement("button");
    sendBtnLocal.type = "button";
    sendBtnLocal.className = "message-action send";
    sendBtnLocal.textContent = "📤 Send";
    sendBtnLocal.addEventListener("click", () => transmitToNetherking(message, sendBtnLocal));

    actions.append(saveBtn, sendBtnLocal);
    container.appendChild(actions);
  }

  function renderHistory() {
    if (!chatLog) return;
    syncStageLayout();
    chatLog.replaceChildren();

    chatHistory.forEach((message, index) => {
      const bubble = document.createElement("div");
      bubble.className = `chat-bubble ${message.sender}-bubble`;

      if (message.storyIndex) {
        const heading = document.createElement("strong");
        heading.textContent = "📖 Oracle Stories Archive";
        bubble.appendChild(heading);
        bubble.appendChild(document.createElement("br"));
        bubble.appendChild(document.createElement("br"));

        message.storyIndex.stories.forEach(story => {
          const link = document.createElement("a");
          link.href = "#";
          link.className = "story-link";
          link.textContent = story.title;
          link.addEventListener("click", event => {
            event.preventDefault();
            loadStory(story.id);
          });
          bubble.appendChild(document.createTextNode("• "));
          bubble.appendChild(link);
          bubble.appendChild(document.createTextNode(` (${story.genre})`));
          bubble.appendChild(document.createElement("br"));
        });
      } else if (message.storyChapter) {
        if (message.storyChapter.imageUrl) {
          const image = document.createElement("img");
          image.src = message.storyChapter.imageUrl;
          image.alt = message.storyChapter.title || "Oracle story image";
          image.className = "story-image";
          bubble.appendChild(image);
        }
        const title = document.createElement("h3");
        title.className = "story-title";
        title.textContent = message.storyChapter.title || "Untitled Chapter";
        const content = document.createElement("p");
        content.className = "story-content";
        content.textContent = message.storyChapter.content || "";
        bubble.append(title, content);
        if (Array.isArray(message.storyChapter.choices) && message.storyChapter.choices.length) {
          const choices = document.createElement("div");
          choices.className = "story-choice-row";
          message.storyChapter.choices.forEach(choice => {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.textContent = choice.label;
            btn.addEventListener("click", async () => {
              window.NetherWorldState?.flag("oracle-choice:" + choice.id);
              if (choice.flag) window.NetherWorldState?.flag(choice.flag);
              window.NetherWorldState?.event("oracle_choice", {
                storyId: message.storyId,
                chapterId: message.chapterId,
                choiceId: choice.id,
                flag: choice.flag,
                next: choice.next
              });
              btn.disabled = true;
              btn.textContent = "CHOICE SEALED ✦";
              if (choice.next) await loadStoryChapter(message.storyId, choice.next, message.storyId);
            });
            choices.append(btn);
          });
          bubble.appendChild(choices);
        }
      } else if (message.archive) {
        const archive = message.archive;
        const image = document.createElement("img");
        image.src = archive.imageUrl;
        image.alt = `${archive.folder} ${archive.number}`;
        image.loading = "eager";
        image.className = "message-media";
        image.onerror = () => {
          image.alt = "Archive image unavailable";
          image.style.display = "none";
        };
        bubble.appendChild(image);

        if (archive.clipUrl) {
          const video = document.createElement("video");
          video.src = archive.clipUrl;
          video.controls = true;
          video.muted = true;
          video.loop = true;
          video.playsInline = true;
          video.preload = "metadata";
          video.className = "archive-video";
          bubble.appendChild(video);
        }

        const label = document.createElement("div");
        label.className = "message-meta";
        label.textContent = `Archive Pulled: ${archive.folder} #${archive.number}`;
        bubble.appendChild(label);
      } else {
        if (message.imageBase64) {
          const image = document.createElement("img");
          image.src = message.imageBase64;
          image.alt = "Oracle vision";
          image.className = "message-media";
          bubble.appendChild(image);
        }
        const text = document.createElement("div");
        text.textContent = String(message.rawText || message.text || "");
        text.style.whiteSpace = "pre-wrap";
        bubble.appendChild(text);
      }

      if (message.sender === "user" || message.sender === "oracle") {
        appendActionButtons(bubble, message, index);
      }
      chatLog.appendChild(bubble);
    });

    if (chatContainer) chatContainer.scrollTop = chatContainer.scrollHeight;
  }

  function renderRelics() {
    const relicsList = document.getElementById("relics-list");
    if (!relicsList) return;
    const saved = chatHistory.filter(message => message.saved);
    relicsList.replaceChildren();

    if (!saved.length) {
      const empty = document.createElement("p");
      empty.style.cssText = "color:#777;font-size:.82rem;";
      empty.textContent = "No relics preserved yet.";
      relicsList.appendChild(empty);
      return;
    }

    saved.forEach(message => {
      const item = document.createElement("div");
      item.className = "relic-item";
      const text = document.createElement("div");
      text.className = "relic-item-title";
      text.textContent = String(message.rawText || message.text || "").slice(0, 120);
      const actions = document.createElement("div");
      actions.className = "relic-item-actions";
      const unbind = document.createElement("button");
      unbind.type = "button";
      unbind.textContent = "Unbind";
      unbind.addEventListener("click", async () => {
        const libraryType = message.libraryType === "story" ? "story" : "oracle_response";
        const itemKey = message.libraryKey || (libraryType + ":" + message.id);
        try {
          const response = await fetch("/api/member-library", {
            method: "POST",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "unsave", itemType: libraryType, itemKey })
          });
          if (!response.ok && response.status !== 401) throw new Error("Cloud unbind failed.");
          message.saved = false;
          message.cloudSaved = false;
          persistHistory();
          renderHistory();
          renderRelics();
        } catch (error) {
          notify(error.message || "The relic could not be unbound.", "error");
        }
      });
      actions.appendChild(unbind);
      item.append(text, actions);
      relicsList.appendChild(item);
    });
  }

  function commitNodeToChatLog(sender, node, isSaved = false, base64 = null, rawText = "", structured = null) {
    const message = { sender, id: crypto.randomUUID(), text: rawText || node.textContent || "", saved: isSaved, imageBase64: base64, rawText };
    if (structured?.type === "story_index" && Array.isArray(structured.stories)) {
      message.storyIndex = { stories: structured.stories };
    }
    if (structured?.type === "story_chapter") {
      message.libraryType = "story";
      message.storyId = String(structured.storyId || "");
      message.chapterId = String(structured.chapterId || "");
      message.libraryKey = "story:" + message.storyId + ":" + message.chapterId;
      message.storyChapter = {
        title: String(structured.title || ""),
        content: String(structured.content || ""),
        imageUrl: String(structured.imageUrl || ""),
        choices: Array.isArray(structured.choices) ? structured.choices : []
      };
      message.text = message.storyChapter.content;
    } else if (sender === "oracle") {
      message.libraryType = "oracle_response";
      message.libraryKey = "oracle:" + message.id;
    }
    chatHistory.push(message);
    if (chatHistory.length > 40) chatHistory.shift();
    recordGrimoireActivity(message);
    persistHistory();
    renderHistory();
    renderRelics();
    return message;
  }

  function commitToChatLog(sender, text, isSaved = false, base64 = null, rawText = "") {
    const message = { sender, id: crypto.randomUUID(), text: String(text || ""), saved: isSaved, imageBase64: base64, rawText: rawText || String(text || "") };
    if (sender === "oracle") {
      message.libraryType = "oracle_response";
      message.libraryKey = "oracle:" + message.id;
    }
    chatHistory.push(message);
    if (chatHistory.length > 40) chatHistory.shift();
    recordGrimoireActivity(message);
    persistHistory();
    renderHistory();
    renderRelics();
    return message;
  }

  async function showArchive(folderInput, number) {
    const safeFolder = normalizeVaultKey(folderInput) || "Otm";
    const safeNumber = Number(number);
    if (!Number.isInteger(safeNumber) || safeNumber < 1) {
      commitToChatLog("system", "⚠️ Invalid archive plate number.");
      return;
    }

    const totalPlates = Number(window.ArchiveVaultStats?.[safeFolder] || 0);
    if (totalPlates === 0 && safeFolder !== "Otm") {
      commitToChatLog("system", `▧ Vault ${safeFolder} is awaiting media uploads. Visit the ${safeFolder} corridor on Floor 2 once plates are committed.`);
      return;
    }

    const imageUrl = `/gallery/${encodeURIComponent(safeFolder)}/${safeNumber}.jpg`;
    const imageExists = await new Promise(resolve => {
      const image = new Image();
      image.onload = () => resolve(true);
      image.onerror = () => resolve(false);
      image.src = imageUrl;
    });

    if (!imageExists) {
      commitToChatLog("system", `⚠️ Archive plate ${safeFolder} #${safeNumber} does not exist yet.`);
      return;
    }

    const clipFile = findClipForVault(safeFolder, safeNumber);
    const clipUrl = clipFile ? `/gallery/${encodeURIComponent(safeFolder)}/Clips/${encodeURIComponent(clipFile)}` : null;

    commitToChatLog("user", `${safeFolder} ${safeNumber}`, false, null, `${safeFolder} ${safeNumber}`);

    const message = {
      sender: "oracle",
      id: crypto.randomUUID(),
      text: `Archive Pulled: ${safeFolder} #${safeNumber}`,
      rawText: `Archive Pulled: ${safeFolder} #${safeNumber}`,
      saved: false,
      imageBase64: null,
      archive: { folder: safeFolder, number: safeNumber, imageUrl, clipUrl }
    };

    chatHistory.push(message);
    if (chatHistory.length > 40) chatHistory.shift();
    persistHistory();
    renderHistory();
    renderRelics();

    window.__ORACLE_3D__?.showArchiveRelic({
      vault: safeFolder,
      number: safeNumber,
      imageUrl,
      clipUrl
    });

    postEvent("oracle_lookup", {
      vault: safeFolder,
      imageNumber: safeNumber,
      clipRange: clipFile ? clipFile.match(/^(\d+-\d+)/)?.[1] || "" : ""
    });
  }

  async function askOracle(message) {
    if (sendBtn) {
      sendBtn.disabled = true;
      sendBtn.setAttribute("aria-busy", "true");
    }
    const userSignet = currentIdentity?.displayName || localStorage.getItem("user-signet") || "Unknown Soul";
    try {
      const response = await fetch("/api/oracle", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-nether-visitor": window.NetherWorldState?.visitorKey?.() || localStorage.getItem("nether-visitor-key") || ""
        },
        body: JSON.stringify({
          visitorKey: window.NetherWorldState?.visitorKey?.() || localStorage.getItem("nether-visitor-key") || "",
          prompt: message.rawText || message.text || "",
          history: chatHistory.slice(-60).map(item => ({ role: item.sender === "oracle" ? "assistant" : "user", content: item.rawText || item.text || "" })),
          state: window.NetherWorldState?.get?.() || {},
          imageAttached: Boolean(message.imageBase64),
          chamber: currentChamber
        })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "The Oracle did not answer.");
      oracleVoiceButton.disabled = data.voiceEnabled === false;
      oracleVoiceButton.title = oracleVoiceButton.disabled ? "Oracle voice responses are disabled by the Imperial Sanctum." : "Read the latest Oracle response aloud.";
      if (oracleVoiceButton.disabled) oracleVoiceButton.textContent = "VOICE SEALED";
      else if (oracleVoiceButton.textContent === "VOICE SEALED") oracleVoiceButton.textContent = "☽ READ ALOUD";
      const replyText = data.text || "The Oracle remains silent.";
      commitToChatLog("oracle", replyText);
      const userPrompt = String(message.rawText || message.text || "");
      if (/\b(tale|story|chronicle|omen|vision)\b/i.test(userPrompt)) {
        const frames = resolveStoryVisualFrames({
          storyId: "example",
          title: userPrompt.slice(0, 48),
          content: replyText
        });
        window.__ORACLE_3D__?.showStoryFrames(frames, { title: "Oracle Vision" });
      }
      window.NetherWorldState?.event("oracle_answered", { memoryCount: data.memoryCount || 0 });
    } catch (error) {
      commitToChatLog("system", "⚠️ " + (error.message || "The Oracle could not answer."));
    } finally {
      if (sendBtn) {
        sendBtn.disabled = false;
        sendBtn.removeAttribute("aria-busy");
      }
    }
  }

  function processInput() {
    if (!promptBox) return;
    const rawQuery = promptBox.value.trim();
    if (!rawQuery && !pendingImageBase64) return;

    if (rawQuery.toLowerCase() === "clear") {
      chatHistory = [];
      localStorage.removeItem("oracle-chat-history");
      renderHistory();
      renderRelics();
      promptBox.value = "";
      promptBox.style.height = "auto";
      return;
    }

    const archiveMatch = rawQuery.match(/^(?:(?:show|pull)\s+(?:me\s+)?([a-z]+(?:\s+of\s+fame)?)\s*#?\s*(\d+)|([a-z]+(?:\s+of\s+fame)?)\s*#?\s*(\d+))$/i);
    const matchedVault = archiveMatch ? normalizeVaultKey(archiveMatch[1] || archiveMatch[3]) : null;
    if (archiveMatch && matchedVault && VAULT_KEYS.includes(matchedVault) && !pendingImageBase64) {
      const number = Number(archiveMatch[2] || archiveMatch[4]);
      showArchive(matchedVault, number);
    } else if (window.__ORACLE_LIVE_VOICE__?.active && rawQuery && !pendingImageBase64) {
      commitToChatLog("user", rawQuery, false, null, rawQuery);
      window.__ORACLE_LIVE_VOICE__.sendText(rawQuery);
    } else {
      const displayText = rawQuery || "Vision attached";
      const message = commitToChatLog("user", displayText, false, pendingImageBase64, rawQuery || "Vision attached");
      askOracle(message);
      transmitToNetherking(message, null);
    }

    promptBox.value = "";
    promptBox.style.height = "auto";
    pendingImageBase64 = null;
    if (fileUpload) fileUpload.value = "";
  }

  sendBtn?.addEventListener("click", processInput);
  promptBox?.addEventListener("keydown", event => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      processInput();
    }
  });

  document.querySelectorAll(".quick-pill").forEach(button => {
    button.addEventListener("click", () => {
      promptBox.value = button.dataset.prompt || "";
      processInput();
    });
  });

  const relicsSidebar = document.getElementById("relics-sidebar");
  document.getElementById("open-relics")?.addEventListener("click", () => relicsSidebar?.classList.remove("hidden"));
  document.getElementById("close-relics")?.addEventListener("click", () => relicsSidebar?.classList.add("hidden"));

  const visionModal = document.getElementById("vision-board-modal");
  document.getElementById("open-vision-board")?.addEventListener("click", () => visionModal?.classList.remove("hidden"));
  document.getElementById("close-vision-board")?.addEventListener("click", () => visionModal?.classList.add("hidden"));
  document.getElementById("clear-vision-board")?.addEventListener("click", () => {
    const zone = document.getElementById("vision-canvas-dropzone");
    if (zone) zone.replaceChildren();
  });

  let liveBuffers = { user: "", oracle: "" };
  window.__ORACLE_STAGE_HOOKS__ = {
    getCurrentChamber: () => currentChamber,
    pullPlate: (vault, number) => showArchive(vault, number),
    onLiveError: (msg) => {
      commitToChatLog("system", "⚠️ " + msg);
      notify(msg, "error");
    },
    onLiveReady: (info) => {
      liveBuffers = { user: "", oracle: "" };
      commitToChatLog("system", `🎙 Live Oracle Voice awakened for ${String(info?.rank || "Commoner").toUpperCase()} ${String(info?.displayName || "Unbound Soul").toUpperCase()}. Speak aloud or type below.`);
    },
    onLiveTranscript: (sender, chunk) => {
      liveBuffers[sender] = (liveBuffers[sender] || "") + chunk;
    },
    onLiveTurnComplete: () => {
      if (liveBuffers.user.trim()) commitToChatLog("user", liveBuffers.user.trim(), false, null, liveBuffers.user.trim());
      if (liveBuffers.oracle.trim()) commitToChatLog("oracle", liveBuffers.oracle.trim(), false, null, liveBuffers.oracle.trim());
      liveBuffers = { user: "", oracle: "" };
    },
    onLiveToolEvent: (name, payload) => {
      if (name === "pullGalleryRelic" && payload) {
        window.__ORACLE_3D__?.showArchiveRelic(payload);
        const msg = {
          sender: "oracle",
          id: crypto.randomUUID(),
          text: `Archive Pulled: ${payload.vault} #${payload.number}`,
          rawText: `Archive Pulled: ${payload.vault} #${payload.number}`,
          saved: false,
          imageBase64: null,
          archive: { folder: payload.vault, number: payload.number, imageUrl: payload.imageUrl, clipUrl: payload.clipUrl }
        };
        chatHistory.push(msg);
        persistHistory();
        renderHistory();
      } else if (name === "presentStoryScene" && payload?.frames) {
        window.__ORACLE_3D__?.showStoryFrames(payload.frames, payload);
      }
    }
  };

  document.addEventListener("netherworld:identity-ready", event => renderRankStrip(event.detail));
  renderRankStrip(currentIdentity);
  renderHistory();
  renderRelics();
});
