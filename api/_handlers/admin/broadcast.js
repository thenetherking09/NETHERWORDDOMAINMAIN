import { requireCastlePermission } from "../../_lib/castle-auth.js";
import { supabaseRequest, json, methodNotAllowed, cleanString } from "../../_lib/supabase.js";

const MAX_TELEGRAM_MESSAGE_LENGTH = 4096;
const DECREE_PREFIX = "📡 [REALM-WIDE IMPERIAL DECREE]\n\n";

function escapeHtml(value) {
    return String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

export default async function handler(req, res) {
    const admin = await requireCastlePermission(req, res, "ADMIN_BROADCAST");
    if (!admin) return;
    if (req.method !== "POST") return methodNotAllowed(res, ["POST"]);

    const message = cleanString(req.body?.message, MAX_TELEGRAM_MESSAGE_LENGTH);
    if (!message) return json(res, 400, { success: false, error: "Broadcast message is empty." });

    const renderedLength = DECREE_PREFIX.length + message.length;
    if (renderedLength > MAX_TELEGRAM_MESSAGE_LENGTH) {
        return json(res, 400, { success: false, error: `Broadcast is too long. Maximum message length is ${MAX_TELEGRAM_MESSAGE_LENGTH - DECREE_PREFIX.length} characters.` });
    }

    const token = process.env.TELEGRAM_TOKEN || process.env.TELEGRAM_BOT_TOKEN;
    const chatId = process.env.TELEGRAM_CHAT_ID;
    if (!token || !chatId) return json(res, 500, { success: false, error: "Telegram broadcast configuration is missing." });

    let broadcastId = null;

    try {
        const pending = await supabaseRequest("broadcasts", {
            method: "POST",
            headers: { Prefer: "return=representation" },
            body: JSON.stringify({ message, created_by: admin.id, status: "pending" })
        });
        broadcastId = pending.data?.[0]?.id || null;

        const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                chat_id: chatId,
                text: `📡 <b>[REALM-WIDE IMPERIAL DECREE]</b>\n\n${escapeHtml(message)}`,
                parse_mode: "HTML"
            })
        });

        const telegram = await response.json();
        if (!response.ok || !telegram.ok) {
            if (broadcastId) {
                await supabaseRequest(`broadcasts?id=eq.${encodeURIComponent(broadcastId)}`, {
                    method: "PATCH",
                    headers: { Prefer: "return=minimal" },
                    body: JSON.stringify({ status: "failed" })
                });
            }
            return json(res, 502, { success: false, error: telegram.description || "Telegram broadcast failed." });
        }

        const relaySource = process.env.TELEGRAM_RELAY_SOURCE_CHAT_ID;
        const relayDestination = process.env.TELEGRAM_RELAY_DESTINATION_CHAT_ID;
        const relayEnabled = String(process.env.TELEGRAM_RELAY_ENABLED ?? "true").toLowerCase() !== "false";
        let mirrorDelivered = true;

        if (
            relaySource &&
            relayDestination &&
            relayEnabled &&
            String(chatId) === String(relaySource) &&
            String(relayDestination) !== String(relaySource)
        ) {
            const mirrorResponse = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    chat_id: relayDestination,
                    text: `📡 <b>[REALM-WIDE IMPERIAL DECREE]</b>\n\n${escapeHtml(message)}`,
                    parse_mode: "HTML"
                })
            });
            const mirror = await mirrorResponse.json();
            mirrorDelivered = Boolean(mirrorResponse.ok && mirror.ok);

            if (!mirrorDelivered) {
                console.error("Telegram broadcast mirror failed:", mirror.description || mirrorResponse.status);
            }
        }

        if (broadcastId) {
            await supabaseRequest(`broadcasts?id=eq.${encodeURIComponent(broadcastId)}`, {
                method: "PATCH",
                headers: { Prefer: "return=minimal" },
                body: JSON.stringify({
                    status: mirrorDelivered ? "sent" : "partial",
                    telegram_message_id: String(telegram.result?.message_id || "")
                })
            });
        }

        if (!mirrorDelivered) {
            return json(res, 502, {
                success: false,
                partial: true,
                error: "Broadcast reached the source group, but the destination mirror failed."
            });
        }

        return json(res, 200, { success: true, broadcast: true });
    } catch (error) {
        console.error("Broadcast error:", error);
        if (broadcastId) {
            try {
                await supabaseRequest(`broadcasts?id=eq.${encodeURIComponent(broadcastId)}`, {
                    method: "PATCH",
                    headers: { Prefer: "return=minimal" },
                    body: JSON.stringify({ status: "failed" })
                });
            } catch (statusError) {
                console.error("Unable to update failed broadcast status:", statusError);
            }
        }
        return json(res, 500, { success: false, error: "Broadcast service unavailable." });
    }
}
