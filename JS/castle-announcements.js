(() => {
  "use strict";
  let cursor = 0;
  let voiceEnabled = false;
  let polling = false;
  let hideTimer = null;
  const storageKey = "netherworld.castleVoice";
  try { voiceEnabled = sessionStorage.getItem(storageKey) === "enabled"; } catch {}

  function ensureBanner() {
    let banner = document.getElementById("castle-voice-banner");
    if (!banner) {
      banner = document.createElement("aside");
      banner.id = "castle-voice-banner";
      banner.setAttribute("aria-live", "polite");
      banner.innerHTML = '<span class="voice-banner-kicker">THE CASTLE SPEAKS</span><p class="voice-banner-text"></p>';
      document.body.appendChild(banner);
    }
    return banner;
  }

  function playDarkChime() {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return 0;
      const ctx = new Ctx();
      const now = ctx.currentTime;
      const master = ctx.createGain();
      master.gain.value = 0.22;
      master.connect(ctx.destination);

      // Deep gothic harmonic bell chord before the voice-over speaks
      [98, 146.83, 196, 293.66].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = idx === 0 ? "triangle" : "sine";
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.32 / (idx + 1), now + 0.04);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 1.5 - idx * 0.12);
        osc.connect(gain).connect(master);
        osc.start(now);
        osc.stop(now + 1.6);
      });
      window.setTimeout(() => ctx.close().catch(() => {}), 1800);
      return 650;
    } catch {
      return 0;
    }
  }

  function speak(text) {
    if (!voiceEnabled || !("speechSynthesis" in window)) return;
    const delayMs = playDarkChime();
    window.setTimeout(() => {
      try {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(String(text).slice(0, 500));
        utterance.rate = 0.80;
        utterance.pitch = 0.66;
        utterance.volume = 0.88;
        const voices = window.speechSynthesis.getVoices();
        const preferred = voices.find(v => /en-GB|en-IN/i.test(v.lang)) || voices.find(v => /^en/i.test(v.lang));
        if (preferred) utterance.voice = preferred;
        window.speechSynthesis.speak(utterance);
      } catch {}
    }, delayMs);
  }

  function syncVoiceState() {
    document.dispatchEvent(new CustomEvent("netherworld:voice-state", { detail: { enabled: voiceEnabled } }));
  }

  function toggleVoice() {
    voiceEnabled = !voiceEnabled;
    try { sessionStorage.setItem(storageKey, voiceEnabled ? "enabled" : "disabled"); } catch {}
    syncVoiceState();
    if (voiceEnabled) {
      announce({
        message: "The castle voice awakens. Royal Registry decrees shall echo across every floor.",
        voice_line: "The halls of Netherworld are listening. Every decree of the Nether Emperor shall echo through stone and shadow."
      });
    } else if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
  }

  function announce(event) {
    const spoken = String(event?.voice_line || event?.message || "").slice(0, 500);
    const display = String(event?.message || spoken).slice(0, 280);
    if (!display) return;
    const banner = ensureBanner();
    const textEl = banner.querySelector(".voice-banner-text");
    if (textEl) textEl.textContent = display;
    banner.classList.add("is-speaking");
    window.clearTimeout(hideTimer);
    hideTimer = window.setTimeout(() => banner.classList.remove("is-speaking"), 9000);
    speak(spoken);
    document.dispatchEvent(new CustomEvent("netherworld:castle-announcement", { detail: event }));
  }

  async function request(url) {
    const response = await fetch(url, { credentials: "same-origin", cache: "no-store" });
    const data = await response.json();
    if (!response.ok || !data.success) throw new Error(data.error || "Announcement feed unavailable");
    return data;
  }

  async function poll() {
    if (polling) return;
    polling = true;
    try {
      if (!cursor) {
        const initial = await request("/api/world/broadcasts?cursor=1");
        cursor = initial.cursor || 0;
      } else {
        const data = await request("/api/world/broadcasts?after=" + encodeURIComponent(cursor));
        for (const event of data.events || []) {
          cursor = Math.max(cursor, Number(event.id) || cursor);
          announce(event);
        }
      }
    } catch {}
    finally { polling = false; }
  }

  document.addEventListener("netherworld:toggle-voice", toggleVoice);
  document.addEventListener("netherworld:announce-local", (e) => {
    if (e.detail) announce(e.detail);
  });

  window.NetherCastleVoice = { toggle: toggleVoice, announce, isEnabled: () => voiceEnabled };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => { ensureBanner(); syncVoiceState(); poll(); }, { once: true });
  } else {
    ensureBanner();
    syncVoiceState();
    poll();
  }
  window.setInterval(poll, 14000);
})();
