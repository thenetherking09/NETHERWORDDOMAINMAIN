import fs from "node:fs";
import path from "node:path";
import { GoogleGenAI, Modality, Type } from "@google/genai";
import { WebSocketServer } from "ws";
import { loadWorldIdentity } from "./identity.js";
import { VAULT_KEYS, normalizeVaultKey } from "../../lib/realm-rules.mjs";
import { findMatchingClip } from "../../lib/gallery-3d-layout.mjs";
import { buildOracleLiveSystemInstruction } from "../../lib/oracle-story-3d.mjs";

const ROOT_DIR = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..", "..");

function listVaultClips(vault) {
  try {
    const dir = path.join(ROOT_DIR, "gallery", vault, "Clips");
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir).filter((f) => /\.(mp4|webm|mov)$/i.test(f));
  } catch {
    return [];
  }
}

function sendJsonWs(ws, payload) {
  if (ws.readyState === ws.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

const pullGalleryRelicDecl = {
  name: "pullGalleryRelic",
  description: "Displays a numbered plate image and any linked video clip from a Floor 2 Gallery vault on the 3D Oracle Sanctum stage.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      vault: {
        type: Type.STRING,
        description: "Vault name (Otm, Otn, Cleave, Tape, Stuff, Mix, Handgag, Blindfold, Other, HallOfFame). Defaults to Otm."
      },
      plateNumber: {
        type: Type.INTEGER,
        description: "Positive integer plate number (e.g., 1..400 in Otm; plates 349..352 include a video clip)."
      }
    },
    required: ["plateNumber"]
  }
};

const presentStorySceneDecl = {
  name: "presentStoryScene",
  description: "Presents illustrated visual storytelling cards onto the 3D Oracle Sanctum stage while the Oracle narrates a dark tale or story scene.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      storyTitle: {
        type: Type.STRING,
        description: "Atmospheric title for the illustrated story beat."
      },
      sceneCaption: {
        type: Type.STRING,
        description: "Concise gothic caption shown on the 3D story placard."
      },
      vault: {
        type: Type.STRING,
        description: "Optional gallery vault for companion visual relic (e.g., Otm)."
      },
      plateNumber: {
        type: Type.INTEGER,
        description: "Optional plate number to summon into the story frame."
      },
      useExampleStory: {
        type: Type.BOOLEAN,
        description: "Set true to display artwork from The Wada chronicle (/oracle-story/stories/example)."
      }
    },
    required: ["storyTitle", "sceneCaption"]
  }
};

export function attachOracleLiveUpgrade(httpServer) {
  const wss = new WebSocketServer({ noServer: true });

  httpServer.on("upgrade", async (req, socket, head) => {
    let pathname = "/";
    try {
      pathname = new URL(req.url || "/", "http://localhost").pathname;
    } catch {
      socket.destroy();
      return;
    }
    if (pathname !== "/api/oracle-live") return;

    wss.handleUpgrade(req, socket, head, async (clientWs) => {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        sendJsonWs(clientWs, {
          type: "error",
          code: "MISSING_API_KEY",
          error: "Real-time Oracle Voice requires GEMINI_API_KEY to be configured on the server."
        });
        clientWs.close(1008, "GEMINI_API_KEY missing");
        return;
      }

      let identity = null;
      try {
        identity = await loadWorldIdentity(req);
      } catch {}

      let chamber = "oracle";
      try {
        const parsedUrl = new URL(req.url || "/", "http://localhost");
        chamber = parsedUrl.searchParams.get("chamber") || "oracle";
      } catch {}

      let session = null;
      let closed = false;

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          apiVersion: "v1beta",
          headers: {
            "User-Agent": "aistudio-build"
          }
        }
      });

      const handleToolCall = (call) => {
        const args = call?.args || {};
        if (call.name === "pullGalleryRelic") {
          const safeVault = normalizeVaultKey(args.vault) || "Otm";
          const num = Math.max(1, Number.parseInt(args.plateNumber, 10) || 1);
          const clips = listVaultClips(safeVault);
          const clipInfo = findMatchingClip(clips, num);
          const clipUrl = clipInfo
            ? `/gallery/${encodeURIComponent(safeVault)}/Clips/${encodeURIComponent(clipInfo.filename)}`
            : null;
          const imageUrl = `/gallery/${encodeURIComponent(safeVault)}/${num}.jpg`;

          sendJsonWs(clientWs, {
            type: "tool_event",
            name: "pullGalleryRelic",
            payload: {
              vault: safeVault,
              number: num,
              imageUrl,
              clipUrl
            }
          });

          session?.sendToolResponse({
            functionResponses: [{
              id: call.id,
              name: call.name,
              response: {
                displayed: true,
                vault: safeVault,
                plateNumber: num,
                hasClip: Boolean(clipUrl)
              }
            }]
          });
          return;
        }

        if (call.name === "presentStoryScene") {
          const safeVault = normalizeVaultKey(args.vault) || "Otm";
          const plateNum = Number.parseInt(args.plateNumber, 10);
          const validNum = Number.isInteger(plateNum) && plateNum > 0 ? plateNum : 17;
          const secondNum = ((validNum + 14) % 50) + 1;
          const frames = args.useExampleStory
            ? [
                {
                  id: `story-omen-${validNum}`,
                  title: String(args.storyTitle || "The Wada"),
                  caption: String(args.sceneCaption || "Courtyard of stone and whispering eaves"),
                  imageUrl: `/gallery/Otm/${validNum}.jpg`,
                  vault: "Otm",
                  number: validNum,
                  accent: "#e5c366"
                },
                {
                  id: "story-wada",
                  title: "Sanctum Chronicle",
                  caption: "Archival Plate · The Wada",
                  imageUrl: "/oracle-story/stories/example/image-01.webp",
                  accent: "#c084fc"
                }
              ]
            : [
                {
                  id: `live-story-${safeVault}-${validNum}`,
                  title: String(args.storyTitle || "Vision of the Abyss"),
                  caption: String(args.sceneCaption || ""),
                  imageUrl: `/gallery/${encodeURIComponent(safeVault)}/${validNum}.jpg`,
                  vault: safeVault,
                  number: validNum,
                  accent: "#c084fc"
                },
                {
                  id: `live-story-companion-${secondNum}`,
                  title: "Chronicle Echo",
                  caption: "Whispered beside the Dais",
                  imageUrl: `/gallery/Otm/${secondNum}.jpg`,
                  vault: "Otm",
                  number: secondNum,
                  accent: "#e5c366"
                }
              ];

          sendJsonWs(clientWs, {
            type: "tool_event",
            name: "presentStoryScene",
            payload: {
              title: String(args.storyTitle || "Dark Tale"),
              content: String(args.sceneCaption || ""),
              frames
            }
          });

          session?.sendToolResponse({
            functionResponses: [{
              id: call.id,
              name: call.name,
              response: { displayed: true, frameCount: frames.length }
            }]
          });
        }
      };

      try {
        session = await ai.live.connect({
          model: "gemini-3.8-live",
          config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: "Charon" }
              }
            },
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            tools: [{ functionDeclarations: [pullGalleryRelicDecl, presentStorySceneDecl] }],
            systemInstruction: buildOracleLiveSystemInstruction(identity, chamber)
          },
          callbacks: {
            onopen: () => {
              sendJsonWs(clientWs, {
                type: "ready",
                rank: identity?.rank || "Commoner",
                displayName: identity?.displayName || identity?.signet || "Unbound Soul",
                chamber
              });
            },
            onmessage: (message) => {
              const content = message?.serverContent;
              if (content?.inputTranscription?.text) {
                sendJsonWs(clientWs, { type: "inputTranscript", text: content.inputTranscription.text });
              }
              if (content?.outputTranscription?.text) {
                sendJsonWs(clientWs, { type: "outputTranscript", text: content.outputTranscription.text });
              }
              if (content?.interrupted) {
                sendJsonWs(clientWs, { type: "interrupted" });
              }
              if (content?.turnComplete) {
                sendJsonWs(clientWs, { type: "turnComplete" });
              }
              for (const part of content?.modelTurn?.parts ?? []) {
                if (part.inlineData?.data) {
                  sendJsonWs(clientWs, { type: "audio", data: part.inlineData.data });
                }
              }
              for (const call of message?.toolCall?.functionCalls ?? []) {
                handleToolCall(call);
              }
            },
            onerror: (err) => {
              sendJsonWs(clientWs, {
                type: "error",
                error: err?.message || "Oracle Live session encountered an error."
              });
            },
            onclose: () => {
              if (!closed && clientWs.readyState === clientWs.OPEN) {
                sendJsonWs(clientWs, { type: "closed" });
                clientWs.close();
              }
            }
          }
        });
      } catch (err) {
        console.error("Oracle Live connect error:", err);
        sendJsonWs(clientWs, {
          type: "error",
          error: err?.message || "Unable to connect to Gemini Live Oracle service."
        });
        clientWs.close();
        return;
      }

      clientWs.on("message", (raw) => {
        if (!session || closed) return;
        try {
          const msg = JSON.parse(raw.toString());
          if (msg.audio) {
            session.sendRealtimeInput({
              audio: { data: msg.audio, mimeType: "audio/pcm;rate=16000" }
            });
          } else if (msg.text) {
            session.sendRealtimeInput({
              text: String(msg.text).slice(0, 1500)
            });
          }
        } catch {}
      });

      clientWs.on("close", () => {
        closed = true;
        try {
          session?.close?.();
        } catch {}
      });
    });
  });

  return wss;
}
