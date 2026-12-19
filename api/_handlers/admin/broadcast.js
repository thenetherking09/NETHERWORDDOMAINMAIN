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

async function updateBroadcastStatus(id, patch) {
  if (!id) return;
  try {
    await supabaseRequest(`broadcasts?id=eq.${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify(patch)
    });
  } catch (error) {
    console.error("Broadcast audit status update failed:", error);
  }
}

export default async function handler(req, res) {
  const admin = await requireCastlePermission(req, res, "ADMIN_BROADCAST");
  if (!admin) return;
  if (req.method !== "POST") return methodNotAllowed(res, ["POST"]);

  const message = cleanString(req.body?.message, MAX_TELEGRAM_MESSAGE_LENGTH);
  if (!message) return json(res, 400, { success: false, error: "Broadcast message is empty." });
  if (DECREE_PREFIX.length + message.length > MAX_TELEGRAM_MESSAGE_LENGTH) {
    return json(res, 400, {
      success: false,
      error: `Broadcast is too long. Maximum message length is ${MAX_TELEGRAM_MESSAGE_LENGTH - DECREE_PREFIX.length} characters.`
    });
  }

  let broadcastId = null;
  let decreeId = null;

  try {
    const pending = await supabaseRequest("broadcasts", {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ message, created_by: admin.id, status: "pending" })
    });
    if (!pending.response.ok || !pending.data?.[0]?.id) {
      return json(res, 503, { success: false, error: "The decree audit record could not be created." });
    }
    broadcastId = pending.data[0].id;

    // The castle archive is the primary publication record. Telegram is only a relay.
    const decree = await supabaseRequest("world_broadcast_events", {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({
        event_key: "imperial_decree",
        location: "grand_hall",
        message,
        voice_line: message.slice(0, 500),
        audience: "all",
        payload: { type: "imperial_decree", created_by: admin.id },
        broadcast_id: String(broadcastId)
      })
    });
    if (!decree.response.ok || !decree.data?.[0]?.id) {
      await updateBroadcastStatus(broadcastId, { status: "failed" });
      return json(res, 503, { success: false, error: "The decree could not be written to the castle archive." });
    }
    decreeId = decree.data[0].id;

    const token = process.env.TELEGRAM_TOKEN || process.env.TELEGRAM_BOT_TOKEN;
    const chatId = process.env.TELEGRAM_CHAT_ID;
    if (!token || !chatId) {
      await updateBroadcastStatus(broadcastId, { status: "castle_published" });
      return json(res, 200, {
        success: true,
        castlePublished: true,
        telegramDelivered: false,
        decreeId,
        message: "The imperial decree is published in the Castle. Telegram relay is not configured."
      });
    }

    let telegramMessageId = "";
    let mirrorDelivered = true;
    try {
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
        await updateBroadcastStatus(broadcastId, { status: "castle_published_telegram_failed" });
        return json(res, 200, {
          success: true,
          castlePublished: true,
          telegramDelivered: false,
          decreeId,
          message: "The imperial decree is published in the Castle, but the Telegram relay failed.",
          telegramError: telegram.description || "Telegram delivery failed."
        });
      }
      telegramMessageId = String(telegram.result?.message_id || "");

      const relaySource = process.env.TELEGRAM_RELAY_SOURCE_CHAT_ID;
      const relayDestination = process.env.TELEGRAM_RELAY_DESTINATION_CHAT_ID;
      const relayEnabled = String(process.env.TELEGRAM_RELAY_ENABLED ?? "true").toLowerCase() !== "false";
      if (relaySource && relayDestination && relayEnabled &&
          String(chatId) === String(relaySource) &&
          String(relayDestination) !== String(relaySource)) {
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
      }
    } catch (error) {
      await updateBroadcastStatus(broadcastId, { status: "castle_published_telegram_failed" });
      return json(res, 200, {
        success: true,
        castlePublished: true,
        telegramDelivered: false,
        decreeId,
        message: "The imperial decree is published in the Castle, but the Telegram relay could not be reached."
      });
    }

    await updateBroadcastStatus(broadcastId, {
      status: mirrorDelivered ? "sent" : "partial",
      telegram_message_id: telegramMessageId
    });

    return json(res, 200, {
      success: true,
      castlePublished: true,
      telegramDelivered: true,
      mirrorDelivered,
      decreeId,
      message: mirrorDelivered
        ? "The imperial decree is published in the Castle and relayed to Telegram."
        : "The imperial decree is published in the Castle and primary Telegram channel; the secondary relay failed."
    });
  } catch (error) {
    console.error("Imperial decree publication error:", error);
    if (broadcastId) await updateBroadcastStatus(broadcastId, { status: decreeId ? "castle_published_telegram_failed" : "failed" });
    return json(res, decreeId ? 200 : 503, {
      success: Boolean(decreeId),
      castlePublished: Boolean(decreeId),
      telegramDelivered: false,
      decreeId,
      error: decreeId ? "The decree is safely published in the Castle; the external relay encountered an error." : "The decree could not be published."
    });
  }
}
