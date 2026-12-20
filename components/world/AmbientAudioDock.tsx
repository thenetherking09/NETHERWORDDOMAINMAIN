"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef, useState } from "react";
import {
  AMBIENCE_KEYS,
  type AmbienceKey,
  type AmbienceLevels,
  DEFAULT_AMBIENCE_LEVELS,
} from "@/lib/world/ambience";
import { saveAmbienceLevelsAction } from "@/app/castle/preferences/actions";

type SoundHandle = { nodes: AudioNode[]; gain?: GainNode };
type SaveState = { status: "idle" | "saved" | "error" };

const LABELS: Record<AmbienceKey, string> = {
  wind: "Castle wind",
  bells: "Distant bells",
  torches: "Torch crackle",
  chamber: "Chamber tone",
  whispers: "Distant whispers",
};

function makeNoise(context: AudioContext) {
  const buffer = context.createBuffer(1, context.sampleRate * 3, context.sampleRate);
  const channel = buffer.getChannelData(0);
  for (let i = 0; i < channel.length; i += 1) channel[i] = Math.random() * 2 - 1;
  return buffer;
}

function playBell(context: AudioContext, destination: AudioNode, level: number) {
  const now = context.currentTime;
  const gain = context.createGain();
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, level * 0.12), now + 0.035);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 4.5);
  gain.connect(destination);

  const nodes: AudioNode[] = [gain];
  for (const [frequency, partial] of [[196, 1], [392, 0.34], [587, 0.12]] as const) {
    const oscillator = context.createOscillator();
    oscillator.type = "sine";
    oscillator.frequency.value = frequency;
    const partialGain = context.createGain();
    partialGain.gain.value = partial;
    oscillator.connect(partialGain);
    partialGain.connect(gain);
    oscillator.start(now);
    oscillator.stop(now + 4.6);
    nodes.push(oscillator, partialGain);
  }
  window.setTimeout(() => nodes.forEach((node) => node.disconnect()), 5000);
}

function createLoop(key: AmbienceKey, context: AudioContext, destination: AudioNode, level: number) {
  const gain = context.createGain();
  gain.gain.value = level;
  gain.connect(destination);
  const nodes: AudioNode[] = [gain];

  if (key === "bells") {
    return { nodes, gain };
  }

  if (key === "chamber") {
    for (const [frequency, amount] of [[49, 0.025], [73.4, 0.012]] as const) {
      const oscillator = context.createOscillator();
      oscillator.type = "sine";
      oscillator.frequency.value = frequency;
      const partial = context.createGain();
      partial.gain.value = amount;
      oscillator.connect(partial);
      partial.connect(gain);
      oscillator.start();
      nodes.push(oscillator, partial);
    }
  } else {
    const source = context.createBufferSource();
    source.buffer = makeNoise(context);
    source.loop = true;
    const filter = context.createBiquadFilter();
    if (key === "wind") {
      filter.type = "lowpass";
      filter.frequency.value = 340;
      filter.Q.value = 0.55;
    } else if (key === "torches") {
      filter.type = "bandpass";
      filter.frequency.value = 1650;
      filter.Q.value = 0.7;
    } else {
      filter.type = "bandpass";
      filter.frequency.value = key === "whispers" ? 720 : 420;
      filter.Q.value = key === "whispers" ? 1.4 : 0.5;
    }
    source.connect(filter);
    filter.connect(gain);
    source.start();
    nodes.push(source, filter);
  }

  return { nodes, gain };
}

export function AmbientAudioDock({
  enabled,
  initialVolume,
  initialLevels,
}: {
  enabled: boolean;
  initialVolume: number;
  initialLevels: AmbienceLevels;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(false);
  const [volume, setVolume] = useState(initialVolume);
  const [levels, setLevels] = useState<AmbienceLevels>(initialLevels ?? DEFAULT_AMBIENCE_LEVELS);
  const [saveState, saveAction, saving] = useActionState<SaveState, FormData>(
    saveAmbienceLevelsAction,
    { status: "idle" },
  );
  const contextRef = useRef<AudioContext | null>(null);
  const masterRef = useRef<GainNode | null>(null);
  const handlesRef = useRef<Map<AmbienceKey, SoundHandle>>(new Map());
  const bellTimerRef = useRef<number | null>(null);
  const levelsRef = useRef(levels);

  function updateLevel(key: AmbienceKey, value: number) {
    const next = Math.min(1, Math.max(0, value));
    setLevels((current) => ({ ...current, [key]: next }));
    const handle = handlesRef.current.get(key);
    if (handle?.gain && contextRef.current) {
      handle.gain.gain.setTargetAtTime(next, contextRef.current.currentTime, 0.12);
    }
  }

  function stopAll() {
    if (bellTimerRef.current !== null) {
      window.clearInterval(bellTimerRef.current);
      bellTimerRef.current = null;
    }
    handlesRef.current.forEach((handle) => {
      handle.nodes.forEach((node) => {
        try {
          if ("stop" in node && typeof node.stop === "function") node.stop();
          node.disconnect();
        } catch {
          // Nodes may already have ended.
        }
      });
    });
    handlesRef.current.clear();
    if (masterRef.current && contextRef.current) {
      masterRef.current.gain.setTargetAtTime(0, contextRef.current.currentTime, 0.08);
    }
    setActive(false);
  }

  
  async function startAll() {
    if (!enabled || active) return;
    const context = contextRef.current ?? new AudioContext();
    contextRef.current = context;
    await context.resume();

    const master = context.createGain();
    master.gain.value = volume;
    master.connect(context.destination);
    masterRef.current = master;

    AMBIENCE_KEYS.forEach((key) => {
      if (levels[key] > 0) handlesRef.current.set(key, createLoop(key, context, master, levels[key]));
    });

    bellTimerRef.current = window.setInterval(() => {
      if (levelsRef.current.bells > 0 && masterRef.current) {
        playBell(context, master, levelsRef.current.bells);
      }
    }, 21000);

    setActive(true);
  }

  function playEffect(kind: "footsteps" | "door") {
    const context = contextRef.current;
    const destination = masterRef.current;
    if (!context || !destination || !active) return;
    const now = context.currentTime;
    const noise = context.createBufferSource();
    noise.buffer = makeNoise(context);
    const filter = context.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = kind === "door" ? 180 : 520;
    const envelope = context.createGain();
    const duration = kind === "door" ? 1.25 : 0.22;
    envelope.gain.setValueAtTime(0.0001, now);
    envelope.gain.exponentialRampToValueAtTime(kind === "door" ? 0.22 : 0.12, now + 0.025);
    envelope.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    noise.connect(filter);
    filter.connect(envelope);
    envelope.connect(destination);
    noise.start(now);
    noise.stop(now + duration + 0.03);
    if (kind === "door") {
      const tone = context.createOscillator();
      const toneGain = context.createGain();
      tone.type = "triangle";
      tone.frequency.setValueAtTime(72, now);
      tone.frequency.exponentialRampToValueAtTime(34, now + duration);
      toneGain.gain.setValueAtTime(0.08, now);
      toneGain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      tone.connect(toneGain);
      toneGain.connect(destination);
      tone.start(now);
      tone.stop(now + duration + 0.03);
    }
  }

  useEffect(() => {
    levelsRef.current = levels;
  }, [levels]);

  useEffect(() => {
    if (masterRef.current && contextRef.current) {
      masterRef.current.gain.setTargetAtTime(volume, contextRef.current.currentTime, 0.1);
    }
  }, [volume]);

  useEffect(() => {
    if (!active || !contextRef.current || !masterRef.current) return;
    const context = contextRef.current;
    const master = masterRef.current;
    AMBIENCE_KEYS.forEach((key) => {
      const existing = handlesRef.current.get(key);
      if (levels[key] <= 0 && existing) {
        existing.nodes.forEach((node) => {
          try {
            if ("stop" in node && typeof node.stop === "function") node.stop();
            node.disconnect();
          } catch { /* already stopped */ }
        });
        handlesRef.current.delete(key);
      } else if (levels[key] > 0 && existing?.gain) {
        existing.gain.gain.setTargetAtTime(levels[key], context.currentTime, 0.12);
      } else if (levels[key] > 0 && !existing) {
        handlesRef.current.set(key, createLoop(key, context, master, levels[key]));
      }
    });
  }, [levels, active]);

  useEffect(() => () => {
    if (bellTimerRef.current !== null) window.clearInterval(bellTimerRef.current);
    handlesRef.current.forEach((handle) => {
      handle.nodes.forEach((node) => {
        try {
          if ("stop" in node && typeof node.stop === "function") node.stop();
          node.disconnect();
        } catch {
          // Nodes may already have ended.
        }
      });
    });
    handlesRef.current.clear();
    void contextRef.current?.close();
  }, []);

  return (
    <aside className="ambient-audio-dock" aria-label="Castle atmosphere audio controls">
      <button
        type="button"
        className="ambient-audio-toggle"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <span aria-hidden="true">♫</span>
        <span>Castle Atmosphere</span>
        <span className="ambient-audio-indicator">{active ? "PLAYING" : "SILENT"}</span>
      </button>
      {open ? (
        <div className="ambient-audio-panel">
          <div className="ambient-audio-panel-heading">
            <div>
              <p className="eyebrow">OPTIONAL · MEMBER CONTROLLED</p>
              <h2>Sound of the Castle</h2>
            </div>
            <button type="button" className="ambient-close" onClick={() => setOpen(false)} aria-label="Close audio controls">×</button>
          </div>
          {!enabled ? (
            <p className="ambient-audio-notice">
              Ambient audio is unavailable or disabled. Check your member setting in the{" "}
              <Link href="/castle/locations/BASEMENT_PREFERENCE_ROOM">Preference Chamber</Link>; the global atmosphere may also be muted.
            </p>
          ) : (
            <>
              <div className="ambient-audio-actions">
                {!active ? (
                  <button type="button" className="auth-button" onClick={() => void startAll()}>Begin Atmosphere</button>
                ) : (
                  <button type="button" className="auth-button auth-button-secondary" onClick={stopAll}>Silence the Castle</button>
                )}
                <span>{active ? "Audio is active" : "No sound plays until you begin."}</span>
              </div>
              <form action={saveAction} className="ambient-audio-mix">
                <input type="hidden" name="ambienceLevels" value={JSON.stringify(levels)} />
                <input type="hidden" name="masterVolume" value={String(volume)} />
                <div className="ambient-master-volume">
                  <label htmlFor="castle-master-volume">Master volume</label>
                  <input id="castle-master-volume" type="range" min="0" max="1" step="0.05" value={volume} onChange={(event) => setVolume(Number(event.target.value))} />
                  <output>{Math.round(volume * 100)}%</output>
                </div>
                {AMBIENCE_KEYS.map((key) => (
                  <label className="ambient-level" key={key}>
                    <span>{LABELS[key]}</span>
                    <input
                      type="range"
                      min="0"
                      max="1"
                      step="0.05"
                      value={levels[key]}
                      onChange={(event) => updateLevel(key, Number(event.target.value))}
                    />
                    <output>{Math.round(levels[key] * 100)}%</output>
                  </label>
                ))}
                <button type="submit" className="ambient-save" disabled={saving}> {saving ? "Inscribing…" : "Save Sound Mix"} </button>
                {saveState.status === "saved" ? <p role="status" className="ambient-save-status">Sound mix saved to your chamber.</p> : null}
                {saveState.status === "error" ? <p role="alert" className="auth-error">The sound mix could not be saved.</p> : null}
              </form>
              <div className="ambient-effects">
                <span>ON-DEMAND SOUNDS</span>
                <button type="button" onClick={() => playEffect("footsteps")} disabled={!active}>Footsteps</button>
                <button type="button" onClick={() => playEffect("door")} disabled={!active}>Heavy Door</button>
              </div>
              <p className="ambient-audio-footnote">All sound is synthesized locally in your browser. Nothing is sent or recorded. Sound starts only after you press Begin Atmosphere.</p>
            </>
          )}
        </div>
      ) : null}
    </aside>
  );
}
