const audio = new Audio("/bg/ambient-drone.mp3");
audio.loop = true;
audio.preload = "none";
audio.volume = 0.35;

const toggle = document.getElementById("castle-ambience-toggle");
const mute = document.getElementById("castle-ambience-mute");
const volume = document.getElementById("castle-ambience-volume");

try {
  const savedVolume = Number(localStorage.getItem("castle-ambience-volume"));
  if (Number.isFinite(savedVolume) && savedVolume >= 0 && savedVolume <= 1) audio.volume = savedVolume;
} catch {}

if (volume) volume.value = String(audio.volume);
try { audio.muted = localStorage.getItem("castle-ambience-muted") === "yes"; } catch {}

function updateControls() {
  if (toggle) {
    toggle.textContent = audio.paused ? "ENABLE AMBIENCE" : "AMBIENCE ON";
    toggle.setAttribute("aria-pressed", String(!audio.paused));
  }
  if (mute) {
    mute.textContent = audio.muted ? "UNMUTE" : "MUTE";
    mute.setAttribute("aria-pressed", String(audio.muted));
  }
}

toggle?.addEventListener("click", async () => {
  if (audio.paused) {
    try {
      await audio.play();
    } catch {
      toggle.textContent = "AMBIENCE UNAVAILABLE";
    }
  } else {
    audio.pause();
  }
  updateControls();
});

mute?.addEventListener("click", () => {
  audio.muted = !audio.muted;
  try { localStorage.setItem("castle-ambience-muted", audio.muted ? "yes" : "no"); } catch {}
  updateControls();
});

volume?.addEventListener("input", () => {
  audio.volume = Number(volume.value);
  try { localStorage.setItem("castle-ambience-volume", String(audio.volume)); } catch {}
});

audio.addEventListener("play", updateControls);
audio.addEventListener("pause", updateControls);
updateControls();
