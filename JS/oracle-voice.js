function float32ToPcm16Base64(float32Array) {
  const buffer = new ArrayBuffer(float32Array.length * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < float32Array.length; i += 1) {
    const s = Math.max(-1, Math.min(1, float32Array[i]));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToPcm16Float32(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  const sampleCount = Math.floor(bytes.byteLength / 2);
  const float32 = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i += 1) {
    float32[i] = view.getInt16(i * 2, true) / 32768;
  }
  return float32;
}

class OracleLiveVoiceController {
  constructor() {
    this.btn = document.getElementById("live-voice-btn");
    this.muteBtn = document.getElementById("live-mute-btn");
    this.statusEl = document.getElementById("live-voice-status");
    if (!this.btn) return;

    this.ws = null;
    this.active = false;
    this.muted = false;
    this.inputCtx = null;
    this.outputCtx = null;
    this.mediaStream = null;
    this.processor = null;
    this.source = null;
    this.nextStartTime = 0;
    this.scheduledSources = new Set();

    this.btn.addEventListener("click", () => {
      if (this.active || this.ws) this.stop();
      else this.start();
    });

    this.muteBtn?.addEventListener("click", () => {
      this.muted = !this.muted;
      if (this.muteBtn) {
        this.muteBtn.textContent = this.muted ? "🔇 MIC MUTED" : "🔊 MIC ON";
        this.muteBtn.classList.toggle("active", this.muted);
      }
      this.setStatus(this.muted ? "LIVE VOICE · MIC MUTED" : "LIVE VOICE · LISTENING", false);
    });
  }

  setStatus(text, isError = false) {
    if (!this.statusEl) return;
    if (!text) {
      this.statusEl.textContent = "";
      this.statusEl.hidden = true;
      this.statusEl.classList.remove("is-error");
      return;
    }
    this.statusEl.textContent = text;
    this.statusEl.hidden = false;
    this.statusEl.classList.toggle("is-error", isError);
  }

  syncButtons() {
    this.btn.classList.toggle("active", this.active);
    this.btn.textContent = this.active ? "⏹ END LIVE VOICE" : "🎙 LIVE VOICE";
    if (this.muteBtn) this.muteBtn.hidden = !this.active;
  }

  clearPlaybackQueue() {
    for (const node of this.scheduledSources) {
      try { node.stop(); } catch {}
    }
    this.scheduledSources.clear();
    if (this.outputCtx) {
      this.nextStartTime = this.outputCtx.currentTime;
    } else {
      this.nextStartTime = 0;
    }
  }

  playPcmChunk(base64) {
    if (!this.outputCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      this.outputCtx = new Ctx({ sampleRate: 24000 });
      this.nextStartTime = this.outputCtx.currentTime;
    }
    if (this.outputCtx.state === "suspended") {
      this.outputCtx.resume().catch(() => {});
    }
    const samples = base64ToPcm16Float32(base64);
    if (!samples.length) return;
    const buffer = this.outputCtx.createBuffer(1, samples.length, 24000);
    buffer.copyToChannel(samples, 0);

    const node = this.outputCtx.createBufferSource();
    node.buffer = buffer;
    node.connect(this.outputCtx.destination);

    const now = this.outputCtx.currentTime;
    if (this.nextStartTime < now) this.nextStartTime = now;
    node.start(this.nextStartTime);
    this.nextStartTime += buffer.duration;
    this.scheduledSources.add(node);
    node.onended = () => this.scheduledSources.delete(node);
  }

  async startMicCapture() {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error("Microphone capture is unavailable in this browser context.");
    }
    const Ctx = window.AudioContext || window.webkitAudioContext;
    this.inputCtx = new Ctx({ sampleRate: 16000 });
    this.mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    this.source = this.inputCtx.createMediaStreamSource(this.mediaStream);
    this.processor = this.inputCtx.createScriptProcessor(4096, 1, 1);
    this.source.connect(this.processor);
    this.processor.connect(this.inputCtx.destination);
    this.processor.onaudioprocess = (event) => {
      if (!this.active || this.muted || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
      const base64 = float32ToPcm16Base64(event.inputBuffer.getChannelData(0));
      this.ws.send(JSON.stringify({ audio: base64 }));
    };
  }

  sendText(text) {
    if (!this.active || !this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify({ text: String(text) }));
    return true;
  }

  start() {
    const chamber = window.__ORACLE_STAGE_HOOKS__?.getCurrentChamber?.() || "oracle";
    const proto = location.protocol === "https:" ? "wss:" : "ws:";
    const wsUrl = `${proto}//${location.host}/api/oracle-live?chamber=${encodeURIComponent(chamber)}`;

    this.setStatus("CONNECTING TO LIVE ORACLE...", false);
    this.btn.disabled = true;

    const ws = new WebSocket(wsUrl);
    this.ws = ws;

    ws.onmessage = async (event) => {
      let msg;
      try {
        msg = JSON.parse(event.data);
      } catch {
        return;
      }

      if (msg.type === "error") {
        this.setStatus(msg.error || "Oracle Live error.", true);
        window.__ORACLE_STAGE_HOOKS__?.onLiveError?.(msg.error || "Oracle Live error.");
        this.stop({ preserveStatus: true });
        return;
      }

      if (msg.type === "ready") {
        this.active = true;
        this.muted = false;
        this.btn.disabled = false;
        this.syncButtons();
        this.setStatus("LIVE VOICE · INITIALIZING MIC...", false);
        try {
          await this.startMicCapture();
          this.setStatus(`LIVE VOICE · CONNECTED (${String(msg.rank || "COMMONER").toUpperCase()})`, false);
        } catch (micErr) {
          this.setStatus(`LIVE VOICE · TYPE MODE (${micErr.message || "No mic"})`, false);
          if (this.muteBtn) this.muteBtn.hidden = true;
        }
        window.__ORACLE_STAGE_HOOKS__?.onLiveReady?.(msg);
        return;
      }

      if (msg.type === "audio" && msg.data) {
        this.playPcmChunk(msg.data);
      } else if (msg.type === "interrupted") {
        this.clearPlaybackQueue();
      } else if (msg.type === "inputTranscript" && msg.text) {
        window.__ORACLE_STAGE_HOOKS__?.onLiveTranscript?.("user", msg.text);
      } else if (msg.type === "outputTranscript" && msg.text) {
        window.__ORACLE_STAGE_HOOKS__?.onLiveTranscript?.("oracle", msg.text);
      } else if (msg.type === "turnComplete") {
        window.__ORACLE_STAGE_HOOKS__?.onLiveTurnComplete?.();
      } else if (msg.type === "tool_event") {
        window.__ORACLE_STAGE_HOOKS__?.onLiveToolEvent?.(msg.name, msg.payload);
      }
    };

    ws.onerror = () => {
      this.setStatus("Unable to connect to Oracle Live WebSocket.", true);
      this.stop({ preserveStatus: true });
    };

    ws.onclose = () => {
      if (this.ws === ws) {
        const hadError = this.statusEl?.classList.contains("is-error");
        this.stop({ preserveStatus: hadError });
      }
    };
  }

  stop(options = {}) {
    this.active = false;
    this.btn.disabled = false;
    this.syncButtons();
    this.clearPlaybackQueue();

    if (this.processor) {
      try { this.processor.disconnect(); } catch {}
      this.processor = null;
    }
    if (this.source) {
      try { this.source.disconnect(); } catch {}
      this.source = null;
    }
    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach((t) => {
        try { t.stop(); } catch {}
      });
      this.mediaStream = null;
    }
    if (this.inputCtx) {
      try { this.inputCtx.close(); } catch {}
      this.inputCtx = null;
    }
    if (this.outputCtx) {
      try { this.outputCtx.close(); } catch {}
      this.outputCtx = null;
    }
    if (this.ws) {
      const oldWs = this.ws;
      this.ws = null;
      try {
        if (oldWs.readyState === WebSocket.OPEN || oldWs.readyState === WebSocket.CONNECTING) {
          oldWs.close();
        }
      } catch {}
    }
    if (!options.preserveStatus) {
      this.setStatus("", false);
    }
  }
}

document.addEventListener("DOMContentLoaded", () => {
  window.__ORACLE_LIVE_VOICE__ = new OracleLiveVoiceController();
});
