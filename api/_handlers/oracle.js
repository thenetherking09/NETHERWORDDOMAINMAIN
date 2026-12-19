import { supabaseRequest, json, methodNotAllowed, cleanString, consumeRateLimit, getClientIp } from "../_lib/supabase.js";
import { loadWorldIdentity } from "../_lib/identity.js";

const CHAMBERS = {
  oracle: { role: "general counsel, omens, and guidance for the living realm" },
  story_archive: { role: "established story canon, chapter continuity, and narrative lore" },
  vision_chamber: { permission: "oracle.vision_chamber", role: "interpretation of uploaded visions, symbols, and visual omens" },
  memory_vault: { permission: "oracle.memory_vault", role: "private recollection of this member's Oracle history and recorded realm events" },
  deep_archive: { permission: "oracle.deep_archive", role: "deep archive research and cross-referencing established discoveries and canon" },
  creation_chamber: { permission: "oracle.creation_chamber", role: "collaborative creation of original stories, characters, artifacts, and world lore" }
};

function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try { return new URL(origin).host === req.headers.host; } catch { return false; }
}

function boundedInteger(value, fallback, min, max) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(min, Math.min(max, Math.floor(number))) : fallback;
}

function safeHistory(value, limit = 12) {
  if (!Array.isArray(value)) return [];
  return value.slice(-Math.max(1, limit) * 2)
    .map(item => ({
      role: item?.role === "assistant" ? "assistant" : "user",
      content: cleanString(item?.content, 2000)
    }))
    .filter(item => item.content);
}

function fallbackVision(prompt, state, memory, identity, chamber) {
  const discoveries = Array.isArray(state?.discoveries) ? state.discoveries.slice(-5) : [];
  const sigils = Array.isArray(state?.sigils) ? state.sigils.slice(-5) : [];
  const mood = cleanString(state?.mood || "WATCHFUL", 40) || "WATCHFUL";
  const rank = cleanString(identity?.rank || "Commoner", 30);
  const name = cleanString(identity?.displayName || identity?.signet || "member", 100);
  const standing = " The Registry identifies " + name + " as " + rank + ".";
  const lead = prompt ? "The Oracle has heard: “" + prompt.slice(0, 240) + "”" : "The Oracle has heard the silence behind your question.";
  return lead + "\n\nFrom the " + chamber.replace(/_/g, " ") + ", the Oracle attends to " + CHAMBERS[chamber].role + ". The Netherworld is presently " + mood.toLowerCase() + ". " +
    (discoveries.length ? "Your path bears " + discoveries.join(", ") + "." : "No major discovery has yet been sealed to your name.") + " " +
    (sigils.length ? "The sigils answering you are " + sigils.join(", ") + "." : "No sigil has answered your blood yet.") +
    "\n\nThe next omen is not a command. It is a consequence waiting for your next choice." +
    (memory.length ? " The Oracle remembers the last words you placed before it." : "") + standing;
}

async function callProvider(prompt, history, state, imageAttached, identity, chamber) {
  const url = process.env.ORACLE_API_URL;
  if (!url) return null;
  const headers = { "Content-Type": "application/json" };
  if (process.env.ORACLE_API_KEY) headers.Authorization = "Bearer " + process.env.ORACLE_API_KEY;
  const payload = {
    model: process.env.ORACLE_MODEL || undefined,
    system: "You are the Oracle of Netherworld Domain. Respond in atmospheric, concise gothic prose. Treat supplied realm state and authenticated Royal Registry identity as canon. Recognize the visitor by rank and relationship without inventing permissions. Never grant access or privileges yourself. Current chamber: " + chamber + ". Chamber mandate: " + CHAMBERS[chamber].role + ". Stay within this mandate. Do not claim to access records absent from supplied context.",
    messages: [...history.map(item => ({ role: item.role, content: item.content })), {
      role: "user",
      content: prompt || (imageAttached ? "Interpret the attached vision." : "Speak.")
    }],
    realmState: state,
    identity: identity ? {
      displayName: identity.displayName,
      rank: identity.rank,
      chamber: identity.chamber,
      title: identity.title,
      reputations: identity.reputations,
      permissions: identity.permissions,
      achievements: identity.achievements
    } : null
  };
  const response = await fetch(url, {
    method: "POST",
    headers,
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(12000)
  });
  if (!response.ok) throw new Error("Oracle provider unavailable.");
  const data = await response.json();
  return cleanString(data.text || data.response || data.output || data.choices?.[0]?.message?.content || "", 6000) || null;
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (!sameOrigin(req)) return json(res, 403, { success: false, error: "Cross-origin request denied." });
  if (req.method !== "POST") return methodNotAllowed(res, ["POST"]);

  let identity = null;
  try { identity = await loadWorldIdentity(req); }
  catch { return json(res, 503, { success: false, error: "The Signet Registry is temporarily unavailable." }); }
  if (!identity) return json(res, 401, { success: false, error: "Bind your Signet before entering the Oracle Walkway." });

  let settings = {
    enabled: true,
    voice_enabled: true,
    max_history: 12,
    memory_limit: 12,
    maintenance_message: ""
  };
  try {
    const result = await supabaseRequest("castle_oracle_settings?select=enabled,voice_enabled,max_history,memory_limit,maintenance_message&id=eq.1&limit=1");
    if (!result.response.ok) throw new Error("Oracle settings query failed.");
    if (result.data?.[0]) settings = { ...settings, ...result.data[0] };
  } catch {
    return json(res, 503, { success: false, error: "Oracle configuration is unavailable." });
  }
  if (settings.enabled === false) {
    return json(res, 503, {
      success: false,
      error: cleanString(settings.maintenance_message, 300) || "The Oracle is temporarily sealed for maintenance."
    });
  }

  if (!await consumeRateLimit("oracle:" + identity.id + ":" + getClientIp(req), 60, 12)) {
    return json(res, 429, { success: false, error: "The Oracle requires silence before another question." });
  }

  const maxHistory = boundedInteger(settings.max_history, 12, 4, 30);
  const memoryLimit = boundedInteger(settings.memory_limit, 12, 4, 40);
  const voiceEnabled = settings.voice_enabled !== false;
  const body = req.body || {};
  const prompt = cleanString(body.prompt, 2000);
  const state = body.state && typeof body.state === "object" && !Array.isArray(body.state) ? body.state : {};
  const history = safeHistory(body.history, maxHistory);
  const imageAttached = Boolean(body.imageAttached);
  const chamber = cleanString(body.chamber || "oracle", 40);
  if (!Object.prototype.hasOwnProperty.call(CHAMBERS, chamber)) {
    return json(res, 400, { success: false, error: "Unknown Oracle chamber." });
  }

  const required = CHAMBERS[chamber].permission;
  if (required && !identity.permissions.includes(required)) {
    return json(res, 403, { success: false, error: "The " + chamber.replace(/_/g, " ") + " remains sealed by the Royal Registry." });
  }

  // Memory keys are derived from the authenticated member ID, never a client-supplied visitor key.
  const memoryKey = "member-" + identity.id;
  let memory = [];
  try {
    const result = await supabaseRequest("oracle_memory?select=messages&visitor_key=eq." + encodeURIComponent(memoryKey) + "&limit=1");
    memory = safeHistory(result.data?.[0]?.messages, memoryLimit);
  } catch {}

  const combined = safeHistory([...memory, ...history], maxHistory);
  let answer = null;
  try { answer = await callProvider(prompt, combined, state, imageAttached, identity, chamber); }
  catch (error) { console.error("Oracle provider:", error.message); }
  if (!answer) answer = fallbackVision(prompt, state, memory, identity, chamber);

  const next = [
    ...memory,
    { role: "user", content: prompt || (imageAttached ? "[vision attached]" : "Speak.") },
    { role: "assistant", content: answer }
  ].slice(-memoryLimit * 2);
  const record = {
    visitor_key: memoryKey,
    messages: next,
    member_signet: identity.signet,
    updated_at: new Date().toISOString()
  };
  try {
    await supabaseRequest("oracle_memory?on_conflict=visitor_key", {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify(record)
    });
  } catch (error) { console.error("Oracle memory persistence:", error.message); }

  return json(res, 200, {
    success: true,
    text: answer,
    memoryCount: next.length,
    chamber,
    voiceEnabled
  });
}
