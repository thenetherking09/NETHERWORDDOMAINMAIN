import { GALLERY_VAULTS, RANK_META, getRankIndex } from "/lib/realm-rules.mjs";

window.__NETHER_HUD_ACTIVE__ = true;

const AUDIO_SETTINGS_KEY = "nether-audio-settings";
const DB_NAME = "nether-audio-vault";
const STORE_NAME = "tracks";
const USER_TRACK_KEY = "user-background";
const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;

let audioSettings = { playing: false, volume: 0.32, source: "default" };
let userAudioEl = null;
let currentObjectUrl = null;
let droneCtx = null;
let droneGain = null;
let droneNodes = [];

function detectWingLabel() {
  const path = location.pathname.toLowerCase();
  if (path.includes("admin")) return "F3 · EMPEROR'S CONTROL";
  if (path.includes("gallery")) return "F2 · GALLERY WING";
  if (path.includes("oracle")) return "F1 · ORACLE WING";
  if (path.includes("contact")) return "F1 · SUMMONS & COMMUNITY";
  if (path.includes("profile")) return "BASEMENT · CHAMBER OF SOULS";
  if (path.includes("map")) return "3D REALM CARTOGRAPHY";
  return "F1 · GRAND CASTLE";
}

function readAudioSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem(AUDIO_SETTINGS_KEY) || "null");
    if (saved && typeof saved === "object") audioSettings = { ...audioSettings, ...saved };
  } catch {}
  const parsedVolume = Number(audioSettings.volume);
  audioSettings.volume = Number.isFinite(parsedVolume) ? Math.min(1, Math.max(0, parsedVolume)) : 0.32;
  // Ambient sound never resumes automatically after a page reload.
  audioSettings.playing = false;
  audioSettings.source = audioSettings.source === "user" ? "user" : "default";
}

function persistAudioSettings() {
  try { localStorage.setItem(AUDIO_SETTINGS_KEY, JSON.stringify(audioSettings)); } catch {}
}

function openAudioDb() {
  return new Promise((resolve, reject) => {
    if (!("indexedDB" in window)) return reject(new Error("IndexedDB unavailable"));
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE_NAME);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("Audio DB error"));
  });
}

function dbOp(mode, action) {
  return openAudioDb().then(db => new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, mode);
    const req = action(tx.objectStore(STORE_NAME));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => db.close();
    tx.onerror = () => { db.close(); reject(tx.error); };
  }));
}

function startSynthesizedDrone() {
  stopSynthesizedDrone();
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return false;
  droneCtx = new Ctx();
  droneGain = droneCtx.createGain();
  droneGain.gain.value = audioSettings.volume * 0.24;
  const filter = droneCtx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = 210;
  droneGain.connect(filter).connect(droneCtx.destination);

  [55, 82.41, 110].forEach((freq, i) => {
    const osc = droneCtx.createOscillator();
    osc.type = i === 1 ? "triangle" : "sine";
    osc.frequency.value = freq;
    const g = droneCtx.createGain();
    g.gain.value = i === 0 ? 0.55 : 0.22;
    osc.connect(g).connect(droneGain);
    osc.start();
    droneNodes.push(osc);
  });
  return true;
}

function stopSynthesizedDrone() {
  for (const osc of droneNodes) {
    try { osc.stop(); } catch {}
  }
  droneNodes = [];
  if (droneCtx) {
    droneCtx.close().catch(() => {});
    droneCtx = null;
    droneGain = null;
  }
}

function playArchiveFx(type) {
  if (audioSettings.volume <= 0) return;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const master = ctx.createGain();
    master.gain.value = Math.min(0.38, Math.max(0, audioSettings.volume * 0.38));
    master.connect(ctx.destination);
    const now = ctx.currentTime;
    let closeAfter = 2.8;

    const noise = (duration, filterType, frequency, peak, attack = 0.12, release = duration) => {
      const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * duration), ctx.sampleRate);
      const channel = buffer.getChannelData(0);
      for (let i = 0; i < channel.length; i += 1) {
        const t = i / channel.length;
        const envelope = Math.sin(Math.PI * t) * (0.65 + Math.random() * 0.35);
        channel[i] = (Math.random() * 2 - 1) * envelope;
      }
      const source = ctx.createBufferSource();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      source.buffer = buffer;
      filter.type = filterType;
      filter.frequency.value = frequency;
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.002, peak), now + attack);
      gain.gain.exponentialRampToValueAtTime(0.001, now + release);
      source.connect(filter).connect(gain).connect(master);
      source.start(now);
      source.stop(now + duration);
    };

    const tone = (frequency, duration, peak, wave = "sine", offset = 0, endFrequency = null) => {
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      oscillator.type = wave;
      oscillator.frequency.setValueAtTime(frequency, now + offset);
      if (endFrequency) oscillator.frequency.exponentialRampToValueAtTime(endFrequency, now + offset + duration);
      gain.gain.setValueAtTime(0.001, now + offset);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.002, peak), now + offset + 0.035);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + duration);
      oscillator.connect(gain).connect(master);
      oscillator.start(now + offset);
      oscillator.stop(now + offset + duration + 0.03);
    };

    if (type === "bell") {
      closeAfter = 2.7;
      [146.83, 293.66, 440, 587.33].forEach((frequency, index) => {
        tone(frequency, 2.35 - index * 0.18, 0.25 / (index + 1), "sine");
      });
    } else if (type === "royal") {
      closeAfter = 3.5;
      [110, 164.81, 220, 329.63, 440, 659.25].forEach((frequency, index) => {
        tone(frequency, 3.0 - index * 0.12, 0.2 / (index + 1), "sine");
      });
    } else if (type === "wind") {
      closeAfter = 3.8;
      noise(3.5, "lowpass", 360, 0.2, 0.55, 3.45);
    } else if (type === "footsteps") {
      closeAfter = 1.6;
      [0, 0.42, 0.84].forEach((offset, index) => {
        const oscillator = ctx.createOscillator();
        const gain = ctx.createGain();
        oscillator.type = "sine";
        oscillator.frequency.value = 66 - index * 4;
        gain.gain.setValueAtTime(0.001, now + offset);
        gain.gain.exponentialRampToValueAtTime(0.18, now + offset + 0.025);
        gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.2);
        oscillator.connect(gain).connect(master);
        oscillator.start(now + offset);
        oscillator.stop(now + offset + 0.22);
      });
    } else if (type === "door") {
      closeAfter = 2.8;
      noise(2.45, "lowpass", 230, 0.34, 0.18, 2.4);
      tone(92, 2.2, 0.11, "sawtooth", 0.05, 46);
    } else if (type === "torches") {
      closeAfter = 2.1;
      noise(1.85, "highpass", 1150, 0.11, 0.08, 1.8);
    } else if (type === "whisper") {
      closeAfter = 2.1;
      noise(1.9, "bandpass", 620, 0.12, 0.28, 1.85);
    } else if (type === "chamber") {
      closeAfter = 3.4;
      [55, 82.41, 110, 164.81].forEach((frequency, index) => {
        tone(frequency, 3.0, 0.08 / (index + 1), index === 1 ? "triangle" : "sine");
      });
    }

    window.setTimeout(() => ctx.close().catch(() => {}), (closeAfter + 0.25) * 1000);
  } catch {}
}

function removeLegacyChrome() {
  document.getElementById("universal-realm-navigation")?.remove();
  document.getElementById("nether-audio-controls")?.remove();
  document.getElementById("nether-identity-seal")?.remove();
  document.getElementById("netherworld-castle-announcement")?.remove();
}

function syncVoiceButton() {
  const btn = document.getElementById("hud-voice-btn");
  if (!btn) return;
  let enabled = false;
  try { enabled = sessionStorage.getItem("netherworld.castleVoice") === "enabled"; } catch {}
  btn.classList.toggle("is-active", enabled);
  btn.textContent = enabled ? "🔊 VOICE ON" : "🔇 VOICE";
}

function syncAudioUi(isPlaying) {
  const hudBtn = document.getElementById("hud-audio-btn");
  const drawerBtn = document.getElementById("nether-audio-toggle");
  const vol = document.getElementById("nether-audio-volume");
  const trackEl = document.getElementById("nether-audio-track-name");
  if (hudBtn) {
    hudBtn.classList.toggle("is-active", isPlaying);
    hudBtn.textContent = isPlaying ? "♪ ON" : "♪ AUDIO";
  }
  if (drawerBtn) drawerBtn.textContent = isPlaying ? "🔊 AUDIO ON" : "🔇 AMBIENCE OFF";
  if (vol) vol.value = String(audioSettings.volume);
  if (trackEl) {
    trackEl.textContent = audioSettings.source === "user"
      ? (window.NetherAudioUserName || "Uploaded Local Track")
      : "Synthesized Cathedral Drone";
  }
}

async function applyAudioPlayback(wantPlay) {
  audioSettings.playing = Boolean(wantPlay);
  persistAudioSettings();

  if (!audioSettings.playing) {
    if (userAudioEl) userAudioEl.pause();
    stopSynthesizedDrone();
    syncAudioUi(false);
    return;
  }

  if (audioSettings.source === "user" && userAudioEl && userAudioEl.src) {
    stopSynthesizedDrone();
    userAudioEl.volume = audioSettings.volume;
    try {
      await userAudioEl.play();
      syncAudioUi(true);
      return;
    } catch {}
  }

  const ok = startSynthesizedDrone();
  syncAudioUi(ok);
}

function renderIdentityIntoHud(identity) {
  window.NetherWorldIdentity = identity;
  const rank = identity?.rank || "Commoner";
  const meta = RANK_META[rank] || RANK_META.Commoner;
  document.documentElement.dataset.netherRank = rank.toLowerCase();

  const crest = document.getElementById("hud-identity-crest");
  if (crest) {
    if (!identity) {
      crest.innerHTML = `<span class="hud-crest-badge">◇</span><span>UNBOUND SIGNET</span>`;
    } else {
      const name = String(identity.displayName || identity.signet || "Member").slice(0, 22);
      crest.innerHTML = `<span class="hud-crest-badge" style="color:${meta.color}">${meta.badge}</span><span>${escapeHtml(name)}</span><span class="hud-crest-rank">${escapeHtml(rank)}</span>`;
    }
  }

  const signetDisplay = document.getElementById("signet-display");
  if (signetDisplay && identity) {
    signetDisplay.textContent = `THE ARCHIVE RECOGNIZES: ${identity.displayName || identity.signet}`;
  }

  const adminLink = document.getElementById("hud-drawer-admin-link");
  if (adminLink) {
    const isEmperor = identity?.rank === "Emperor";
    adminLink.querySelector(".drawer-link-note").textContent = isEmperor ? "SOVEREIGN" : "EMPEROR ONLY";
  }

  document.dispatchEvent(new CustomEvent("netherworld:identity-ready", { detail: identity }));
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, ch => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[ch]));
}

async function hydrateIdentity() {
  try {
    const res = await fetch("/api/identity", { credentials: "same-origin", cache: "no-store" });
    const data = await res.json();
    if (data.success && data.authenticated && data.identity) {
      renderIdentityIntoHud(data.identity);
    } else {
      document.documentElement.dataset.netherIdentity = "unbound";
      renderIdentityIntoHud(null);
    }
  } catch {
    renderIdentityIntoHud(null);
  }
}

function buildHud() {
  removeLegacyChrome();
  readAudioSettings();

  if (!document.getElementById("castle-hud-bar")) {
    const bar = document.createElement("header");
    bar.id = "castle-hud-bar";
    bar.setAttribute("role", "banner");
    bar.innerHTML = `
      <div class="hud-group">
        <button type="button" id="realm-menu-toggle" class="hud-btn" aria-expanded="false" aria-controls="realm-side-menu">☰ REALM</button>
        <span id="hud-wing-label">${detectWingLabel()}</span>
      </div>
      <nav class="hud-quick-links" aria-label="Primary castle wings">
        <a class="hud-btn" href="/HTML/index.html" data-wing="index">3D CASTLE</a>
        <a class="hud-btn" href="/HTML/gallery.html" data-wing="gallery">10 CORRIDORS</a>
        <a class="hud-btn" href="/HTML/oracle.html" data-wing="oracle">ORACLE</a>
        <a class="hud-btn" href="/HTML/contact.html" data-wing="contact">COMMUNITY</a>
      </nav>
      <div class="hud-group">
        <a id="hud-identity-crest" href="/HTML/profile.html" title="Enter Basement Chamber of Souls">
          <span class="hud-crest-badge">◇</span><span>SOUL PROFILE</span>
        </a>
        <button type="button" id="hud-voice-btn" class="hud-btn" title="Toggle Castle-Wide Mysterious Voice-Over">🔇 VOICE</button>
        <button type="button" id="hud-audio-btn" class="hud-btn" title="Toggle Ambient Audio">♪ AUDIO</button>
      </div>
    `;
    document.body.prepend(bar);
  }

  // Highlight active quick link
  const p = location.pathname.toLowerCase();
  document.querySelectorAll(".hud-quick-links .hud-btn").forEach(a => {
    const w = a.dataset.wing;
    const active =
      (w === "index" && (p === "/" || p.endsWith("/index.html"))) ||
      (w === "gallery" && p.includes("gallery")) ||
      (w === "oracle" && p.includes("oracle")) ||
      (w === "contact" && (p.includes("contact") || p.includes("community"))) ||
      false;
    if (active) a.setAttribute("aria-current", "page");
  });

  // Remove any old static #realm-side-menu & #realm-menu-scrim to keep one canonical drawer
  document.getElementById("realm-menu-scrim")?.remove();
  document.getElementById("realm-side-menu")?.remove();

  const scrim = document.createElement("div");
  scrim.id = "realm-menu-scrim";
  document.body.appendChild(scrim);

  const vaultLinksHtml = GALLERY_VAULTS.map(v => `
    <a class="realm-drawer-link" href="${v.href}" style="border-left: 3px solid ${v.color};">
      <span><span style="color:${v.accent};margin-right:5px;">${v.numeral}</span>${v.label}</span>
    </a>
  `).join("");

  const drawer = document.createElement("aside");
  drawer.id = "realm-side-menu";
  drawer.setAttribute("aria-hidden", "true");
  drawer.innerHTML = `
    <div class="realm-drawer-head">
      <span class="realm-drawer-title">NETHERWORLD DOMINION</span>
      <button type="button" id="realm-menu-close" class="hud-btn">✕ CLOSE</button>
    </div>
    <div class="realm-drawer-scroll">
      <div class="realm-drawer-section">
        <h3>FLOOR 1 · GRAND GUEST HALL</h3>
        <div class="realm-drawer-links">
          <a class="realm-drawer-link" href="/HTML/index.html"><span>🏰 Castle Entrance &amp; 3D World</span><span>F1</span></a>
          <a class="realm-drawer-link" href="/HTML/oracle.html"><span>☽ Oracle Wing (Left Corridor)</span><span>F1-L</span></a>
          <a class="realm-drawer-link" href="/HTML/contact.html"><span>✉ Summoning &amp; Community Room (Right Corridor)</span><span>F1-R</span></a>
        </div>
      </div>

      <div class="realm-drawer-section">
        <h3>FLOOR 2 · 10 GALLERY CORRIDORS</h3>
        <div class="realm-drawer-vault-grid">
          ${vaultLinksHtml}
        </div>
      </div>

      <div class="realm-drawer-section">
        <h3>BASEMENT &amp; FLOOR 3 · CHAMBERS</h3>
        <div class="realm-drawer-links">
          <a class="realm-drawer-link" href="/HTML/profile.html"><span>✥ Chamber of Souls (Profile)</span><span>B1</span></a>
          <a id="hud-drawer-admin-link" class="realm-drawer-link" href="/admin/admin.html"><span>♛ Emperor's Control Room</span><span class="drawer-link-note">F3</span></a>
        </div>
      </div>

      <div class="realm-drawer-section">
        <h3>CASTLE AUDIO VAULT</h3>
        <div class="realm-drawer-audio">
          <div class="realm-audio-row">
            <button id="nether-audio-toggle" class="hud-btn" type="button">🔇 AMBIENCE OFF</button>
            <label>Vol <input id="nether-audio-volume" type="range" min="0" max="1" step="0.05" value="0.32"></label>
          </div>
          <div id="nether-audio-track-name" style="font-size:0.68rem;color:#d8cba8;margin-bottom:8px;">Synthesized Cathedral Drone</div>
          <div class="realm-audio-row">
            <label class="hud-btn" for="nether-audio-upload" style="cursor:pointer;">🎵 UPLOAD TRACK</label>
            <input id="nether-audio-upload" type="file" accept="audio/*" hidden>
            <button id="nether-audio-default" class="hud-btn" type="button">DEFAULT DRONE</button>
          </div>
          <div class="realm-audio-fx">
            <button class="hud-btn fx-trigger" data-sound="wind" type="button">WIND</button>
            <button class="hud-btn fx-trigger" data-sound="footsteps" type="button">FOOTSTEPS</button>
            <button class="hud-btn fx-trigger" data-sound="door" type="button">HEAVY DOOR</button>
            <button class="hud-btn fx-trigger" data-sound="torches" type="button">TORCHES</button>
            <button class="hud-btn fx-trigger" data-sound="bell" type="button">DISTANT BELL</button>
            <button class="hud-btn fx-trigger" data-sound="royal" type="button">ROYAL BELL</button>
            <button class="hud-btn fx-trigger" data-sound="whisper" type="button">WHISPER</button>
            <button class="hud-btn fx-trigger" data-sound="chamber" type="button">CHAMBER AMBIENCE</button>
          </div>
          <p id="nether-audio-status" class="realm-audio-status"></p>
        </div>
      </div>
    </div>
  `;
  document.body.appendChild(drawer);

  const toggleBtn = document.getElementById("realm-menu-toggle");
  const setOpen = (open) => {
    drawer.classList.toggle("open", open);
    scrim.classList.toggle("open", open);
    drawer.setAttribute("aria-hidden", String(!open));
    toggleBtn?.setAttribute("aria-expanded", String(open));
  };

  toggleBtn?.addEventListener("click", () => setOpen(!drawer.classList.contains("open")));
  scrim.addEventListener("click", () => setOpen(false));
  document.getElementById("realm-menu-close")?.addEventListener("click", () => setOpen(false));

  document.getElementById("hud-voice-btn")?.addEventListener("click", () => {
    document.dispatchEvent(new CustomEvent("netherworld:toggle-voice"));
  });

  document.getElementById("hud-audio-btn")?.addEventListener("click", () => {
    applyAudioPlayback(!audioSettings.playing);
  });

  document.getElementById("nether-audio-toggle")?.addEventListener("click", () => {
    applyAudioPlayback(!audioSettings.playing);
  });

  document.getElementById("nether-audio-volume")?.addEventListener("input", (event) => {
    const nextVolume = Number(event.target.value);
    audioSettings.volume = Number.isFinite(nextVolume) ? Math.min(1, Math.max(0, nextVolume)) : 0.32;
    if (userAudioEl) userAudioEl.volume = audioSettings.volume;
    if (droneGain) droneGain.gain.value = Math.max(0.01, audioSettings.volume * 0.24);
    persistAudioSettings();
  });

  userAudioEl = document.createElement("audio");
  userAudioEl.id = "bg-audio";
  userAudioEl.loop = true;
  document.body.appendChild(userAudioEl);

  if (audioSettings.source === "user") {
    dbOp("readonly", s => s.get(USER_TRACK_KEY)).then(saved => {
      if (saved?.blob instanceof Blob) {
        currentObjectUrl = URL.createObjectURL(saved.blob);
        userAudioEl.src = currentObjectUrl;
        window.NetherAudioUserName = saved.name || "Uploaded Track";
        syncAudioUi(false);
      } else {
        audioSettings.source = "default";
        persistAudioSettings();
      }
    }).catch(() => {});
  }

  document.getElementById("nether-audio-upload")?.addEventListener("change", async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    const statusEl = document.getElementById("nether-audio-status");
    if (!file) return;
    if (!file.type.startsWith("audio/")) {
      if (statusEl) statusEl.textContent = "Only audio files allowed.";
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      if (statusEl) statusEl.textContent = "File exceeds 50 MB local limit.";
      return;
    }
    try {
      await dbOp("readwrite", s => s.put({ blob: file, name: file.name, savedAt: Date.now() }, USER_TRACK_KEY));
      if (currentObjectUrl) URL.revokeObjectURL(currentObjectUrl);
      currentObjectUrl = URL.createObjectURL(file);
      userAudioEl.src = currentObjectUrl;
      audioSettings.source = "user";
      window.NetherAudioUserName = file.name;
      await applyAudioPlayback(true);
      if (statusEl) statusEl.textContent = "Bound locally on this device.";
    } catch {
      if (statusEl) statusEl.textContent = "Could not store audio locally.";
    }
  });

  document.getElementById("nether-audio-default")?.addEventListener("click", async () => {
    try { await dbOp("readwrite", s => s.delete(USER_TRACK_KEY)); } catch {}
    audioSettings.source = "default";
    window.NetherAudioUserName = "";
    if (userAudioEl) userAudioEl.pause();
    await applyAudioPlayback(audioSettings.playing);
    const statusEl = document.getElementById("nether-audio-status");
    if (statusEl) statusEl.textContent = "Restored cathedral drone.";
  });

  drawer.querySelectorAll(".fx-trigger[data-sound]").forEach(btn => {
    btn.addEventListener("click", () => playArchiveFx(btn.dataset.sound));
  });

  syncAudioUi(false);
  syncVoiceButton();
  document.addEventListener("netherworld:voice-state", syncVoiceButton);

  hydrateIdentity();
}

window.NetherWorldIdentityEngine = {
  hydrate: hydrateIdentity,
  render: renderIdentityIntoHud,
  hasRank: (minRank) => getRankIndex(window.NetherWorldIdentity?.rank || "Commoner") >= getRankIndex(minRank)
};

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", buildHud, { once: true });
} else {
  buildHud();
}
