import { RANK_META, hasMinimumRank } from "/lib/realm-rules.mjs";

document.addEventListener("DOMContentLoaded", () => {
  const decreeTemplates = [
    "The gates of the Netherworld shall remain open to the bearer of this decree.",
    "Let the archive remember this name and let the silent halls carry its echo.",
    "By imperial witness, this request is entered into the living chronicle.",
    "The Oracle is commanded to observe the consequences of this summons.",
    "Until the next bell, the realm shall treat this transmission as marked by fate."
  ];

  const submitBtn = document.getElementById("submit-btn");
  const textArea = document.getElementById("contact-text");
  const fileInput = document.getElementById("contact-image");
  const statusDiv = document.getElementById("audio-status");
  const terminal = document.getElementById("transmission-terminal");
  const urgencySelect = document.getElementById("urgency-tier");
  const recordBtn = document.getElementById("record-audio-btn");
  const audioPreview = document.getElementById("audio-preview");

  let mediaRecorder = null;
  let recordedChunks = [];
  let recordedAudioData = null;
  let recordedAudioType = null;
  let activeChannel = "public";
  let currentIdentity = window.NetherWorldIdentity || null;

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

  function resolvePrivilegeTier(identity) {
    if (!identity) return "Standard Whisper";
    const rank = identity.rank || "Commoner";
    const perms = Array.isArray(identity.permissions) ? identity.permissions : [];
    if (rank === "Emperor" || perms.includes("contact.direct_royal_channel")) return "Direct Royal Channel";
    if (hasMinimumRank(rank, "Marquise")) return "Direct Royal Channel";
    if (hasMinimumRank(rank, "Count") || perms.includes("contact.royal_correspondence")) return "Royal Correspondence";
    if (hasMinimumRank(rank, "Viscount") || perms.includes("contact.high_priority")) return "High-Priority Summons";
    if (hasMinimumRank(rank, "Baron") || perms.includes("contact.priority")) return "Priority Summons";
    return "Standard Whisper";
  }

  function renderPrivilegeBanner(identity) {
    currentIdentity = identity || currentIdentity;
    const heading = document.getElementById("contact-rank-heading");
    const desc = document.getElementById("contact-privilege-desc");
    const pill = document.getElementById("contact-privilege-pill");
    const whisperName = document.getElementById("whisper-name");

    const tier = resolvePrivilegeTier(currentIdentity);
    if (pill) pill.textContent = tier.toUpperCase();

    if (!currentIdentity) {
      if (heading) heading.textContent = "FLOOR 1 RIGHT CORRIDOR · UNBOUND VISITOR";
      if (desc) desc.textContent = "Sign in to receive Rank-recognized Summoning priority and Baron+ Council access.";
    } else {
      const rank = currentIdentity.rank || "Commoner";
      const meta = RANK_META[rank] || RANK_META.Commoner;
      const name = currentIdentity.displayName || currentIdentity.signet;
      const chamber = currentIdentity.chamber || "Unchosen Chamber";
      const title = currentIdentity.title ? ` · "${currentIdentity.title}"` : "";
      const councilReady = hasMinimumRank(rank, "Baron") || (currentIdentity.permissions || []).includes("community.council");

      if (heading) heading.textContent = `${meta.badge} ${rank.toUpperCase()} ${String(name).toUpperCase()}${title}`;
      if (desc) desc.textContent = `Chamber: ${chamber} · Summoning Privilege: ${tier} · Council Hall: ${councilReady ? "UNLOCKED" : "BARON+ REQUIRED"}`;
      if (whisperName && !whisperName.value) {
        whisperName.value = name;
      }
    }
    syncChannelComposer();
  }

  function syncChannelComposer() {
    const note = document.getElementById("community-channel-note");
    const composer = document.getElementById("whisper-composer");
    const feedHeading = document.getElementById("community-feed-heading");
    const sendWhisperBtn = document.getElementById("send-whisper-btn");
    const rank = currentIdentity?.rank || "Commoner";
    const perms = Array.isArray(currentIdentity?.permissions) ? currentIdentity.permissions : [];
    const councilAllowed = Boolean(currentIdentity && (hasMinimumRank(rank, "Baron") || perms.includes("community.council")));

    if (activeChannel === "decrees") {
      if (feedHeading) feedHeading.textContent = "ROYAL REGISTRY DECREES & HERALDS";
      if (composer) composer.hidden = true;
      if (note) {
        note.hidden = false;
        note.textContent = "The Royal Decrees ledger records every promotion, chamber grant, and Emperor proclamation broadcast across the castle.";
      }
    } else if (activeChannel === "council") {
      if (feedHeading) feedHeading.textContent = "COUNCIL CHAMBER DISPATCHES (BARON+)";
      if (composer) composer.hidden = !councilAllowed;
      if (sendWhisperBtn) sendWhisperBtn.textContent = "ENTER INTO COUNCIL RECORD";
      if (note) {
        note.hidden = councilAllowed;
        note.textContent = "🔒 Sealed to Baron rank or higher (or souls bearing community.council privilege).";
      }
    } else {
      if (feedHeading) feedHeading.textContent = "PUBLIC HALL CHRONICLE";
      if (composer) composer.hidden = false;
      if (sendWhisperBtn) sendWhisperBtn.textContent = "POST TO PUBLIC HALL";
      if (note) note.hidden = true;
    }
  }

  document.getElementById("generate-decree-btn")?.addEventListener("click", () => {
    const out = document.getElementById("decree-output");
    let signet = "UNKNOWN SOUL";
    try { signet = currentIdentity?.displayName || localStorage.getItem("user-signet") || "UNKNOWN SOUL"; } catch {}
    const rank = currentIdentity?.rank || "Commoner";
    const tier = document.getElementById("urgency-tier")?.value || "Standard Whisper";
    const line = decreeTemplates[Math.floor(Math.random() * decreeTemplates.length)];
    const decree = `DECREE // ${tier.toUpperCase()}\n\n${line}\n\nBEARER: ${rank.toUpperCase()} ${signet.toUpperCase()}\nPRIVILEGE: ${resolvePrivilegeTier(currentIdentity).toUpperCase()}\nSEAL: ${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    if (out) {
      out.textContent = decree;
      out.style.whiteSpace = "pre-wrap";
    }
    window.NetherWorldState?.event("secret_decree_forged", { tier, signet });
  });

  function setStatus(message, color = "#4CAF50") {
    if (statusDiv) {
      statusDiv.textContent = message;
      statusDiv.style.color = color;
    }
    if (terminal) terminal.textContent = message || "[System Ready] Awaiting transmission payload...";
  }

  function blobToDataURL(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error("Unable to prepare voice note."));
      reader.readAsDataURL(blob);
    });
  }

  recordBtn?.addEventListener("click", async () => {
    if (mediaRecorder?.state === "recording") {
      mediaRecorder.stop();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setStatus("VOICE RECORDING IS NOT SUPPORTED BY THIS BROWSER.", "var(--blood-red)");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      recordedChunks = [];
      recordedAudioData = null;
      recordedAudioType = null;
      const preferredTypes = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus"];
      const mimeType = preferredTypes.find(type => MediaRecorder.isTypeSupported(type)) || "";
      mediaRecorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      recordedAudioType = mediaRecorder.mimeType || mimeType || "audio/webm";

      mediaRecorder.ondataavailable = event => {
        if (event.data?.size) recordedChunks.push(event.data);
      };
      mediaRecorder.onstop = async () => {
        stream.getTracks().forEach(track => track.stop());
        const blob = new Blob(recordedChunks, { type: recordedAudioType });
        if (blob.size > 2.5 * 1024 * 1024) {
          recordedAudioData = null;
          setStatus("VOICE NOTE TOO LARGE. MAXIMUM 2.5MB.", "var(--blood-red)");
          return;
        }
        recordedAudioData = await blobToDataURL(blob);
        if (audioPreview) {
          if (audioPreview.src?.startsWith("blob:")) URL.revokeObjectURL(audioPreview.src);
          audioPreview.src = URL.createObjectURL(blob);
          audioPreview.hidden = false;
        }
        recordBtn.textContent = "🎙️ Re-record Voice Note";
        setStatus("VOICE NOTE READY FOR TRANSMISSION.");
      };
      mediaRecorder.start();
      recordBtn.textContent = "⏹️ Stop Recording";
      setStatus("RECORDING VOICE NOTE...");
    } catch {
      setStatus("MICROPHONE ACCESS WAS DENIED OR UNAVAILABLE.", "var(--blood-red)");
    }
  });

  function readAsDataURL(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error("Unable to read file."));
      reader.readAsDataURL(file);
    });
  }

  async function makeTributeCard(rawBase64, signet) {
    const canvas = document.createElement("canvas");
    canvas.width = 600;
    canvas.height = 900;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas unavailable.");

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
    img.src = rawBase64;
    await new Promise(resolve => { img.onload = resolve; img.onerror = resolve; });
    if (img.naturalWidth) ctx.drawImage(img, 70, 80, 460, 540);

    ctx.fillStyle = "#d4af37";
    ctx.font = "bold 22px serif";
    ctx.textAlign = "center";
    ctx.fillText(`DIRECT TRIBUTE // ${signet.toUpperCase()}`, 300, 670);
    ctx.fillStyle = "#aaaaaa";
    ctx.font = "16px monospace";
    ctx.fillText("NETHERKING'S HALL", 300, 710);
    ctx.fillStyle = "#9e0b0f";
    ctx.font = "bold 14px serif";
    ctx.fillText("∆ BLOOD PACT TRIBUTE ∆", 300, 780);
    return canvas.toDataURL("image/jpeg", 0.9);
  }

  submitBtn?.addEventListener("click", async () => {
    const text = textArea?.value.trim() || "";
    const file = fileInput?.files?.[0] || null;
    let signet = "Unknown Soul";
    try { signet = currentIdentity?.displayName || localStorage.getItem("user-signet") || "Unknown Soul"; } catch {}
    const urgency = urgencySelect?.value || "Standard Whisper";

    if (!text && !file && !recordedAudioData) {
      setStatus("Please provide text or attach a file.", "var(--blood-red)");
      return;
    }
    if (text.length > 5000) {
      setStatus("Message is too long. Maximum 5000 characters.", "var(--blood-red)");
      return;
    }
    if (file && file.size > 2.5 * 1024 * 1024) {
      setStatus("File too large. Maximum 2.5MB.", "var(--blood-red)");
      return;
    }

    submitBtn.textContent = "TRANSMITTING TO NETHER EMPEROR...";
    submitBtn.disabled = true;
    setStatus("");

    try {
      let fileData = null;
      let fileType = null;

      if (recordedAudioData) {
        fileData = recordedAudioData;
        fileType = recordedAudioType || "audio/webm";
      } else if (file) {
        const rawBase64 = await readAsDataURL(file);
        fileType = file.type;
        if (fileType.startsWith("image/")) {
          fileData = await makeTributeCard(rawBase64, signet);
          fileType = "image/jpeg";
        } else if (fileType.startsWith("audio/") || fileType.startsWith("video/")) {
          fileData = rawBase64;
        } else {
          throw new Error("Only image, audio, and video files are accepted.");
        }
      }

      const contactRecord = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-nether-visitor": getVisitorKey() },
        body: JSON.stringify({
          visitorKey: getVisitorKey(),
          signet,
          urgency,
          message: text,
          mediaType: fileType,
          mediaAttached: Boolean(fileData)
        }),
        keepalive: true
      });
      const contactResult = await contactRecord.json().catch(() => ({}));
      if (!contactRecord.ok) throw new Error(contactResult.error || "Could not record transmission.");

      const finalUrgency = contactResult.contactPrivileges || resolvePrivilegeTier(currentIdentity);
      const details = `Royal Registry channel: ${finalUrgency}\nRank: ${currentIdentity?.rank || "Commoner"}\nVisitor: ${getVisitorKey()}`;

      const response = await fetch("/api/telegram", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-nether-visitor": getVisitorKey() },
        body: JSON.stringify({
          visitorKey: getVisitorKey(),
          type: "contact_form",
          user: signet,
          details,
          text,
          fileData,
          fileType
        })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Transmission failed.");
      if (result.skipped) {
        setStatus("REQUEST SAVED, BUT THE TELEGRAM BOT RELAY IS NOT CONFIGURED. Use the Direct Telegram link above to send this message to @thedevilalive.", "#d8bd83");
        return;
      }

      await fetch("/api/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ eventType: "contact_submit", visitorKey: getVisitorKey() }),
        keepalive: true
      }).catch(() => {});

      window.NetherWorldState?.event("contact_submit", { urgency, textLength: text.length, signet });
      window.NetherWorldState?.setMood("ATTENTIVE");
      setStatus(`SUCCESSFULLY TRANSMITTED — ${finalUrgency.toUpperCase()}.`);
      window.NetherUI?.toast(`Summons sent under ${finalUrgency}.`, "success");

      if (textArea) textArea.value = "";
      if (fileInput) fileInput.value = "";
      recordedAudioData = null;
      recordedAudioType = null;
      recordedChunks = [];
      if (audioPreview) {
        audioPreview.pause();
        if (audioPreview.src?.startsWith("blob:")) URL.revokeObjectURL(audioPreview.src);
        audioPreview.removeAttribute("src");
        audioPreview.hidden = true;
      }
      if (recordBtn) recordBtn.textContent = "🎙️ Record Voice Note";
    } catch (error) {
      setStatus(`TRANSMISSION FAILED: ${error.message}`, "var(--blood-red)");
      window.NetherUI?.toast(error.message, "error");
    } finally {
      submitBtn.textContent = "SEND REQUEST TO TELEGRAM";
      submitBtn.disabled = false;
    }
  });

  let whispersFetchSeq = 0;
  async function loadRealmWhispers() {
    const feed = document.getElementById("recent-contact-feed");
    if (!feed) return;
    const seq = ++whispersFetchSeq;
    try {
      const response = await fetch(`/api/realm-messages?channel=${encodeURIComponent(activeChannel)}`, {
        credentials: "same-origin",
        cache: "no-store"
      });
      if (seq !== whispersFetchSeq) return;
      const data = await response.json().catch(() => ({}));
      if (seq !== whispersFetchSeq) return;
      feed.replaceChildren();
      if (!response.ok) {
        const lock = document.createElement("p");
        lock.className = "realm-whisper";
        lock.textContent = data.error || "This hall is sealed.";
        feed.append(lock);
        return;
      }
      const messages = Array.isArray(data.messages) ? data.messages : [];
      if (!messages.length) {
        const empty = document.createElement("p");
        empty.className = "realm-whisper";
        empty.textContent = activeChannel === "decrees"
          ? "No Royal Registry decrees have been proclaimed yet."
          : "No entries in this hall yet. Speak the first word.";
        feed.append(empty);
        return;
      }
      messages.forEach(m => {
        const row = document.createElement("article");
        row.className = "realm-whisper";

        const header = document.createElement("div");
        header.className = "realm-whisper-header";

        const rank = m.rank || "Commoner";
        const meta = RANK_META[rank] || RANK_META.Commoner;
        const badge = document.createElement("span");
        badge.className = "whisper-rank-tag";
        badge.style.color = meta.color;
        badge.style.borderColor = meta.color;
        badge.textContent = `${meta.badge} ${rank}`;

        const name = document.createElement("strong");
        name.textContent = String(m.display_name || "Anonymous Soul") + (m.title ? ` · "${m.title}"` : "");

        const chamber = document.createElement("span");
        chamber.className = "whisper-chamber-tag";
        chamber.textContent = m.chamber ? `[${m.chamber}]` : "";

        header.append(badge, name, chamber);

        const text = document.createElement("p");
        text.textContent = String(m.message || "");

        const time = document.createElement("time");
        time.textContent = new Date(m.created_at).toLocaleString();

        row.append(header, text, time);
        feed.append(row);
      });
    } catch {
      if (seq !== whispersFetchSeq) return;
      feed.replaceChildren();
      const err = document.createElement("p");
      err.className = "realm-whisper";
      err.textContent = "Unable to load Community Hall messages right now.";
      feed.append(err);
    }
  }

  document.querySelectorAll(".community-tab-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      activeChannel = btn.dataset.channel || "public";
      document.querySelectorAll(".community-tab-btn").forEach(b => {
        const on = b === btn;
        b.classList.toggle("active", on);
        b.setAttribute("aria-selected", String(on));
      });
      syncChannelComposer();
      loadRealmWhispers();
    });
  });

  document.getElementById("send-whisper-btn")?.addEventListener("click", async () => {
    const button = document.getElementById("send-whisper-btn");
    const msgInput = document.getElementById("whisper-message");
    const message = msgInput?.value.trim() || "";
    const displayName = document.getElementById("whisper-name")?.value.trim() || "Anonymous Soul";
    const status = document.getElementById("whisper-status");
    if (message.length < 3) {
      if (status) status.textContent = "WHISPER TOO SHORT (MIN 3 CHARS).";
      return;
    }
    if (button?.disabled) return;
    if (button) {
      button.setAttribute("aria-busy", "true");
      button.disabled = true;
    }
    try {
      const response = await fetch("/api/realm-messages", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          visitorKey: getVisitorKey(),
          displayName,
          message,
          channel: activeChannel === "council" ? "council" : "public"
        })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Failed");
      if (msgInput) msgInput.value = "";
      if (status) {
        status.textContent = data.published
          ? "ENTRY INSCRIBED IN THE HALL CHRONICLE."
          : "WHISPER SUBMITTED FOR MODERATION.";
      }
      window.NetherWorldState?.event("community_whisper", { displayName, channel: activeChannel });
      await loadRealmWhispers();
    } catch (error) {
      if (status) status.textContent = String(error.message || "WHISPER FAILED.");
    } finally {
      if (button) {
        button.disabled = false;
        button.removeAttribute("aria-busy");
      }
    }
  });

  document.addEventListener("netherworld:identity-ready", event => {
    renderPrivilegeBanner(event.detail);
    loadRealmWhispers();
  });
  document.addEventListener("netherworld:castle-announcement", () => {
    if (activeChannel === "decrees") loadRealmWhispers();
  });

  renderPrivilegeBanner(currentIdentity);
  loadRealmWhispers();
});
