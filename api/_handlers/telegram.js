export const config = { api: { bodyParser: { sizeLimit: "4mb" } } };

import { consumeRateLimit, getClientIp } from "../_lib/supabase.js";
import { requireCastlePermission } from "../_lib/castle-auth.js";

const ALLOWED_TYPES = new Set(["identify_self","soul_bound","gallery_share","contact_form","oracle_submission","oracle_auto_submission","daily_stats"]);

function sameOrigin(req) {
    const origin = req.headers.origin;
    if (!origin) return true;
    try { return new URL(origin).host === req.headers.host; } catch { return false; }
}

function escapeTelegramHtml(value) {
    return String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

function stripHtml(value) {
    return String(value ?? "").replace(/<[^>]*>/g, "");
}

function cleanTelegramText(value, max = 4000) {
    return escapeTelegramHtml(stripHtml(value)).trim().slice(0, max);
}

function getTelegramTargets(groupChatId, personalChatId, type) {
    const targets = new Set();

    if (groupChatId) targets.add(String(groupChatId));

    // The relay is intentionally limited to the two application-generated
    // notifications that belong in the public Hall:
    //   1. identify_self = NEW [NEW VISITOR] GRIMOIRE SIGNET
    //   2. admin_broadcast is handled by /api/admin/broadcast.js
    // Other Telegram transmissions remain in their original destinations.
    const relaySource = process.env.TELEGRAM_RELAY_SOURCE_CHAT_ID;
    const relayDestination = process.env.TELEGRAM_RELAY_DESTINATION_CHAT_ID;
    const relayEnabled = String(process.env.TELEGRAM_RELAY_ENABLED ?? "true").toLowerCase() !== "false";
    if (
        groupChatId &&
        relaySource &&
        relayDestination &&
        relayEnabled &&
        String(groupChatId) === String(relaySource) &&
        String(relayDestination) !== String(relaySource) &&
        type === "identify_self"
    ) {
        targets.add(String(relayDestination));
    }

    if (
        personalChatId &&
        personalChatId !== groupChatId &&
        [
            "oracle_submission",
            "oracle_auto_submission",
            "contact_form",
            "daily_stats"
        ].includes(type)
    ) {
        targets.add(String(personalChatId));
    }

    return [...targets];
}

function getHeader(type) {
    switch (type) {
        case "identify_self":
            return "👁️ <b>NEW [NEW VISITOR] GRIMOIRE SIGNET</b>";
        case "soul_bound":
        case "gallery_share":
            return "🩸 <b>NEW [SOUL BOUND ABYSSAL RELIC]</b>";
        case "contact_form":
            return "📜 <b>NEW [DIRECT TRIBUTE / PACT]</b>";
        case "oracle_submission":
        case "oracle_auto_submission":
            return "🔮 <b>NEW [ORACLE VISION / RELIC TAROT]</b>";
        case "daily_stats":
            return "📊 <b>[END OF DAY — TOP VIEWED ABYSSAL ARTIFACTS]</b>";
        default:
            return "∆‡Ω⚚⊗ <b>[REALM ACTIVITY]</b> ⊗⚚Ω‡∆";
    }
}

function getMediaType(fileType = "") {
    const type = String(fileType).toLowerCase();
    if (type.startsWith("audio/")) return "audio";
    if (type.startsWith("video/")) return "video";
    if (type.startsWith("image/")) return "image";
    return null;
}

function validateBase64Payload(fileData) {
    if (!fileData) throw new Error("Missing media data.");

    const raw = String(fileData);
    const base64Data = raw.includes(",") ? raw.split(",", 2)[1] : raw;
    if (!base64Data || !/^[A-Za-z0-9+/=\r\n]+$/.test(base64Data)) {
        throw new Error("Invalid media encoding.");
    }

    const normalized = base64Data.replace(/\s/g, "");
    const estimatedBytes = Math.floor(normalized.length * 0.75);
    if (estimatedBytes > 2.5 * 1024 * 1024) {
        throw new Error("Media exceeds the 2.5MB transmission limit.");
    }

    return normalized;
}

function buildMultipartBody({ boundary, chatId, fieldName, filename, mimeType, buffer, caption }) {
    const safeCaption = stripHtml(caption).slice(0, 1000);
    return Buffer.concat([
        Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="chat_id"\r\n\r\n${chatId}\r\n`),
        Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="caption"\r\n\r\n${safeCaption}\r\n`),
        Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${fieldName}"; filename="${filename}"\r\nContent-Type: ${mimeType}\r\n\r\n`),
        buffer,
        Buffer.from(`\r\n--${boundary}--\r\n`)
    ]);
}

async function sendMedia({ token, chatId, messageText, fileData, fileType }) {
    const mediaType = getMediaType(fileType);
    if (!mediaType) throw new Error("Unsupported media type.");

    const base64Data = validateBase64Payload(fileData);
    const buffer = Buffer.from(base64Data, "base64");
    const boundary = `NetherBoundary${Date.now()}${Math.random().toString(16).slice(2)}`;

    let fieldName;
    let filename;
    let endpoint;

    if (mediaType === "audio") {
        fieldName = "voice";
        filename = fileType.includes("ogg") ? "tribute.ogg" : "tribute.webm";
        endpoint = `https://api.telegram.org/bot${token}/sendVoice`;
    } else if (mediaType === "video") {
        fieldName = "video";
        filename = "artifact.mp4";
        endpoint = `https://api.telegram.org/bot${token}/sendVideo`;
    } else {
        fieldName = "photo";
        filename = "artifact.jpg";
        endpoint = `https://api.telegram.org/bot${token}/sendPhoto`;
    }

    const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": `multipart/form-data; boundary=${boundary}` },
        body: buildMultipartBody({
            boundary,
            chatId,
            fieldName,
            filename,
            mimeType: fileType || "application/octet-stream",
            buffer,
            caption: messageText
        })
    });

    const json = await response.json();
    if (!json.ok) throw new Error(json.description || "Telegram media transmission failed.");
    return json;
}

async function sendText({ token, chatId, messageText }) {
    const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            chat_id: chatId,
            text: messageText,
            parse_mode: "HTML"
        })
    });

    const json = await response.json();
    if (!json.ok) throw new Error(json.description || "Telegram message transmission failed.");
    return json;
}

async function healthCheck(token, groupChatId) {
    const meResponse = await fetch(`https://api.telegram.org/bot${token}/getMe`);
    const me = await meResponse.json();
    if (!me.ok) throw new Error(me.description || "Telegram bot authentication failed.");

    let group = null;
    if (groupChatId) {
        const chatResponse = await fetch(`https://api.telegram.org/bot${token}/getChat?chat_id=${encodeURIComponent(groupChatId)}`);
        const chat = await chatResponse.json();
        group = {
            configured: true,
            reachable: Boolean(chat.ok),
            title: chat.ok ? chat.result.title || chat.result.username || String(groupChatId) : null
        };
    }

    return {
        bot: {
            configured: true,
            reachable: true,
            username: me.result.username || null,
            name: me.result.first_name || null
        },
        group
    };
}

export default async function handler(req, res) {
    const BOT_TOKEN = process.env.TELEGRAM_TOKEN || process.env.TELEGRAM_BOT_TOKEN;
    const GROUP_CHAT_ID = process.env.TELEGRAM_CHAT_ID;
    const PERSONAL_CHAT_ID = process.env.TELEGRAM_PERSONAL_CHAT_ID;

    if (req.method === "GET") {
        const admin = await requireCastlePermission(req, res, "ADMIN_SYSTEM");
        if (!admin) return;
        if (!BOT_TOKEN) return res.status(200).json({ ok: true, configured: false, reason: "Telegram relay not configured (optional)." });
        try {
            const result = await healthCheck(BOT_TOKEN, GROUP_CHAT_ID);
            return res.status(200).json({ ok: true, ...result });
        } catch (error) {
            return res.status(502).json({ ok: false, error: "Telegram health check failed." });
        }
    }

    if (req.method !== "POST") {
        res.setHeader("Allow", "GET, POST");
        return res.status(405).json({ error: "Method not allowed" });
    }

    if (!sameOrigin(req)) return res.status(403).json({ error: "Cross-origin request denied." });

    if (!BOT_TOKEN || (!GROUP_CHAT_ID && !PERSONAL_CHAT_ID)) {
        return res.status(200).json({ success: true, skipped: true, reason: "Telegram relay not configured." });
    }

    try {
        const { type, text, fileData, fileType, user, details } = req.body || {};
        if (!type || typeof type !== "string" || type.length > 50 || !ALLOWED_TYPES.has(type)) {
            return res.status(400).json({ error: "Invalid transmission type." });
        }

        if (type === "admin_broadcast") {
            return res.status(410).json({ error: "Use /api/admin/broadcast for Admin broadcasts." });
        }

        const visitorKey = String(req.headers["x-nether-visitor"] || req.body?.visitorKey || "").slice(0, 120);
        if (!await consumeRateLimit("telegram:"+visitorKey+":"+getClientIp(req), 60, 8)) return res.status(429).json({ error: "Transmission rate limit reached." });

        const safeText = cleanTelegramText(text, 4000);
        const safeUser = cleanTelegramText(user || "Unknown Soul", 100);
        const safeDetails = cleanTelegramText(details || "", 3000);
        const formattedHeader = getHeader(type);
        const messageText = safeText
            ? `${formattedHeader}\n\n${safeText}`
            : `${formattedHeader}\n\n[User: ${safeUser}]\n${safeDetails}`;

        const targets = getTelegramTargets(GROUP_CHAT_ID, PERSONAL_CHAT_ID, type);
        if (!targets.length) return res.status(500).json({ error: "No Telegram destination configured." });

        for (const chatId of targets) {
            if (fileData && fileType) {
                await sendMedia({ token: BOT_TOKEN, chatId, messageText, fileData, fileType });
            } else {
                await sendText({ token: BOT_TOKEN, chatId, messageText });
            }
        }

        return res.status(200).json({ success: true });
    } catch (error) {
        console.error("Telegram API error:", error);
        return res.status(400).json({ error: error.message || "Telegram transmission failed." });
    }
}
