/* ================================================================
   NETHER UNIVERSAL AUDIO VAULT
   One controller, one button, shared state across public pages.
   User music is stored locally in IndexedDB and never uploaded.
   ================================================================ */
(() => {
    "use strict";

    const DEFAULT_AUDIO = "../bg/ambient-drone.mp3";
    const SETTINGS_KEY = "nether-audio-settings";
    const DB_NAME = "nether-audio-vault";
    const STORE_NAME = "tracks";
    const USER_TRACK_KEY = "user-background";
    const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;

    let audioEl = null;
    let currentObjectUrl = null;
    let settings = { playing: false, volume: 0.35, source: "default" };

    const readSettings = () => {
        try {
            const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "null");
            if (saved && typeof saved === "object") settings = { ...settings, ...saved };
        } catch {}
        settings.volume = Math.min(1, Math.max(0, Number(settings.volume) || 0.35));
        settings.playing = settings.playing === true;
        settings.source = settings.source === "user" ? "user" : "default";
    };

    const persistSettings = () => {
        try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch {}
    };

    const openDb = () => new Promise((resolve, reject) => {
        if (!("indexedDB" in window)) return reject(new Error("IndexedDB unavailable"));
        const request = indexedDB.open(DB_NAME, 1);
        request.onupgradeneeded = () => request.result.createObjectStore(STORE_NAME);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error || new Error("Audio database unavailable"));
    });

    const dbRequest = (mode, action) => openDb().then(db => new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, mode);
        const request = action(tx.objectStore(STORE_NAME));
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
        tx.oncomplete = () => db.close();
        tx.onerror = () => { db.close(); reject(tx.error); };
    }));

    const getUserTrack = () => dbRequest("readonly", store => store.get(USER_TRACK_KEY));
    const saveUserTrack = file => dbRequest("readwrite", store => store.put({
        blob: file,
        name: file.name || "Nether user music",
        savedAt: Date.now()
    }, USER_TRACK_KEY));
    const removeUserTrack = () => dbRequest("readwrite", store => store.delete(USER_TRACK_KEY));

    function createAudioUi() {
        const controls = document.createElement("div");
        controls.id = "nether-audio-controls";
        controls.innerHTML =
            '<button id="nether-audio-button" class="interactive" type="button" aria-expanded="false" aria-controls="nether-audio-panel">🔇 AUDIO VAULT</button>' +
            '<section id="nether-audio-panel" class="nether-audio-panel hidden" aria-label="Universal audio vault">' +
            '<div class="nether-audio-title">THE NETHER AUDIO VAULT</div>' +
            '<div class="nether-audio-row"><button id="nether-audio-toggle" class="interactive" type="button">🔇 SEAL AUDIO</button><label class="nether-audio-volume">Volume <input id="nether-audio-volume" type="range" min="0" max="1" step="0.05" value="0.35"></label></div>' +
            '<div class="nether-audio-track"><span id="nether-audio-track-name">Default Nether ambience</span></div>' +
            '<div class="nether-audio-row"><label class="nether-upload interactive" for="nether-audio-upload">🎵 USE MY MUSIC</label><input id="nether-audio-upload" type="file" accept="audio/*" hidden><button id="nether-audio-default" class="interactive" type="button">USE DEFAULT</button></div>' +
            '<div class="nether-audio-fx-title">RELIC FX</div><div class="nether-audio-fx"><button class="fx-trigger interactive" data-sound="bell" type="button">🔔 Bell Toll</button><button class="fx-trigger interactive" data-sound="thunder" type="button">⚡ Thunder Roll</button><button class="fx-trigger interactive" data-sound="whisper" type="button">👻 Whispers</button></div>' +
            '<p id="nether-audio-status" class="nether-audio-status" aria-live="polite"></p></section>';
        document.body.appendChild(controls);

        const button = controls.querySelector("#nether-audio-button");
        const panel = controls.querySelector("#nether-audio-panel");
        button.addEventListener("click", () => {
            const open = panel.classList.toggle("hidden");
            button.setAttribute("aria-expanded", String(!open));
        });
    }

    const setStatus = message => {
        const el = document.getElementById("nether-audio-status");
        if (el) el.textContent = message || "";
    };

    function playProceduralFx(type) {
        try {
            const AudioContext = window.AudioContext || window.webkitAudioContext;
            if (!AudioContext) throw new Error("Web Audio unavailable");
            const ctx = new AudioContext();
            const master = ctx.createGain();
            master.gain.value = Math.min(0.45, settings.volume);
            master.connect(ctx.destination);

            if (type === "bell") {
                const now = ctx.currentTime;
                [196, 392, 588, 784, 1176].forEach((frequency, index) => {
                    const osc = ctx.createOscillator();
                    const gain = ctx.createGain();
                    osc.type = "sine";
                    osc.frequency.value = frequency;
                    gain.gain.setValueAtTime((0.32 / (index + 1)), now);
                    gain.gain.exponentialRampToValueAtTime(0.001, now + 2.4 - index * 0.2);
                    osc.connect(gain).connect(master);
                    osc.start(now);
                    osc.stop(now + 2.5);
                });
            } else if (type === "thunder") {
                const duration = 2.8;
                const buffer = ctx.createBuffer(1, ctx.sampleRate * duration, ctx.sampleRate);
                const data = buffer.getChannelData(0);
                for (let i = 0; i < data.length; i += 1) {
                    const t = i / data.length;
                    data[i] = (Math.random() * 2 - 1) * (0.7 * (1 - t) * (1 - t) + 0.12);
                }
                const source = ctx.createBufferSource();
                const filter = ctx.createBiquadFilter();
                const gain = ctx.createGain();
                source.buffer = buffer;
                filter.type = "lowpass";
                filter.frequency.value = 180;
                gain.gain.setValueAtTime(0.001, ctx.currentTime);
                gain.gain.exponentialRampToValueAtTime(0.75, ctx.currentTime + 0.18);
                gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
                source.connect(filter).connect(gain).connect(master);
                source.start();
                source.stop(ctx.currentTime + duration);
            } else if (type === "whisper") {
                const duration = 2.2;
                const buffer = ctx.createBuffer(1, ctx.sampleRate * duration, ctx.sampleRate);
                const data = buffer.getChannelData(0);
                for (let i = 0; i < data.length; i += 1) {
                    const t = i / data.length;
                    data[i] = (Math.random() * 2 - 1) * Math.sin(Math.PI * t) * 0.32;
                }
                const source = ctx.createBufferSource();
                const filter = ctx.createBiquadFilter();
                const gain = ctx.createGain();
                source.buffer = buffer;
                filter.type = "bandpass";
                filter.frequency.value = 650;
                filter.Q.value = 1.2;
                gain.gain.value = 0.8;
                source.connect(filter).connect(gain).connect(master);
                source.start();
                source.stop(ctx.currentTime + duration);
            } else {
                ctx.close();
                return;
            }

            setTimeout(() => ctx.close().catch(() => {}), 3200);
        } catch {
            setStatus("FX playback is unavailable in this browser.");
        }
    }

    const updateUi = () => {
        const toggle = document.getElementById("nether-audio-toggle");
        const volume = document.getElementById("nether-audio-volume");
        const track = document.getElementById("nether-audio-track-name");
        if (toggle) toggle.textContent = audioEl?.paused ? "🔇 SEAL AUDIO" : "🔊 AUDIO ON";
        if (volume) volume.value = String(settings.volume);
        if (track) track.textContent = settings.source === "user"
            ? (window.NetherAudioUserName || "My uploaded music")
            : "Default Nether ambience";
    };

    const releaseObjectUrl = () => {
        if (currentObjectUrl) {
            URL.revokeObjectURL(currentObjectUrl);
            currentObjectUrl = null;
        }
    };

    async function applySource(sourceUrl, sourceType, userName, previousObjectUrl = null) {
        audioEl.src = sourceUrl;
        audioEl.load();
        settings.source = sourceType;
        window.NetherAudioUserName = userName || "";
        audioEl.volume = settings.volume;
        if (previousObjectUrl) URL.revokeObjectURL(previousObjectUrl);
        persistSettings();
        updateUi();

        if (settings.playing) {
            try { await audioEl.play(); }
            catch {
                settings.playing = false;
                persistSettings();
                updateUi();
            }
        }
    }

    async function loadUserOrDefault() {
        if (settings.source === "user") {
            try {
                const saved = await getUserTrack();
                if (saved?.blob instanceof Blob) {
                    const previousObjectUrl = currentObjectUrl;
                    currentObjectUrl = URL.createObjectURL(saved.blob);
                    return applySource(currentObjectUrl, "user", saved.name, previousObjectUrl);
                }
            } catch {}
            settings.source = "default";
            persistSettings();
        }
        const previousObjectUrl = currentObjectUrl;
        currentObjectUrl = null;
        return applySource(DEFAULT_AUDIO, "default", "", previousObjectUrl);
    }

    async function togglePlayback() {
        if (audioEl.paused) {
            try { await audioEl.play(); settings.playing = true; }
            catch {
                settings.playing = false;
                setStatus("Audio playback was blocked. Press AUDIO ON again.");
            }
        } else {
            audioEl.pause();
            settings.playing = false;
        }
        persistSettings();
        updateUi();
    }

    async function handleUpload(file) {
        if (!file) return;
        if (!file.type.startsWith("audio/")) {
            setStatus("Only audio files can be bound to the Audio Vault.");
            return;
        }
        if (file.size > MAX_UPLOAD_BYTES) {
            setStatus("That music file is larger than the 50 MB local limit.");
            return;
        }

        try {
            await saveUserTrack(file);
            settings.source = "user";
            settings.playing = true;
            await loadUserOrDefault();
            setStatus("Your music is sealed locally on this device. It is not uploaded to the realm.");
        } catch {
            setStatus("Could not save the music locally on this browser.");
        }
    }

    async function useDefault() {
        try { await removeUserTrack(); } catch {}
        settings.source = "default";
        settings.playing = false;
        persistSettings();
        await loadUserOrDefault();
        setStatus("Default Nether ambience restored.");
    }

    function bindUi() {
        document.getElementById("nether-audio-toggle")?.addEventListener("click", togglePlayback);

        document.getElementById("nether-audio-volume")?.addEventListener("input", event => {
            settings.volume = Math.min(1, Math.max(0, Number(event.target.value)));
            audioEl.volume = settings.volume;
            persistSettings();
        });

        document.getElementById("nether-audio-upload")?.addEventListener("change", event => {
            const file = event.target.files?.[0];
            event.target.value = "";
            handleUpload(file);
        });

        document.getElementById("nether-audio-default")?.addEventListener("click", useDefault);

        document.querySelectorAll(".fx-trigger[data-sound]").forEach(button => {
            button.addEventListener("click", () => playProceduralFx(button.dataset.sound));
        });

        audioEl.addEventListener("play", () => {
            settings.playing = true;
            persistSettings();
            updateUi();
        });

        audioEl.addEventListener("pause", () => {
            settings.playing = false;
            persistSettings();
            updateUi();
        });

        audioEl.addEventListener("error", () => {
            settings.playing = false;
            persistSettings();
            updateUi();
            setStatus("The selected audio could not be played.");
        });
    }

    async function init() {
        if (window.__NETHER_HUD_ACTIVE__) return;
        readSettings();
        createAudioUi();

        audioEl = document.createElement("audio");
        audioEl.id = "bg-audio";
        audioEl.loop = true;
        audioEl.preload = "auto";
        audioEl.volume = settings.volume;
        document.body.appendChild(audioEl);

        await loadUserOrDefault();
        bindUi();
        updateUi();
        window.addEventListener("beforeunload", releaseObjectUrl, { once: true });
    }

    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
    else init();
})();
