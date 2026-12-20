import "server-only";

import type { TelegramEvent, TelegramMedia, TelegramUpdate } from "./types";

const PURCHASE_TERMS = /\b(for\s+purchase|purchase|buy|sell|price|paid\s+edit|paid\s+editing|video\s+edit|photo\s+edit|edit\s+request|commission| заказ|order)\b/i;

function envList(name: string): Set<string> {
  return new Set((process.env[name] ?? "").split(",").map((v) => v.trim()).filter(Boolean));
}

function safeName(value: string | undefined): string {
  return (value ?? "Telegram user").replace(/[<>\r\n]/g, "").slice(0, 80);
}

function mediaFrom(message: NonNullable<TelegramUpdate["message"]>): TelegramMedia | null {
  if (message.photo?.length) {
    return { type: "photo", fileId: message.photo[message.photo.length - 1].file_id };
  }
  if (message.video) return { type: "video", fileId: message.video.file_id, fileName: message.video.file_name, mimeType: message.video.mime_type };
  if (message.document) return { type: "document", fileId: message.document.file_id, fileName: message.document.file_name, mimeType: message.document.mime_type };
  if (message.animation) return { type: "animation", fileId: message.animation.file_id, fileName: message.animation.file_name, mimeType: message.animation.mime_type };
  if (message.audio) return { type: "audio", fileId: message.audio.file_id, fileName: message.audio.file_name, mimeType: message.audio.mime_type };
  if (message.voice) return { type: "voice", fileId: message.voice.file_id };
  if (message.video_note) return { type: "video_note", fileId: message.video_note.file_id };
  return null;
}

function mentionsOwner(message: NonNullable<TelegramUpdate["message"]>): boolean {
  const owner = (process.env.TELEGRAM_OWNER_USERNAME ?? "").replace(/^@/, "").toLowerCase();
  if (!owner) return false;
  const text = message.text ?? message.caption ?? "";
  if (text.toLowerCase().includes(`@${owner}`)) return true;
  const ownerId = Number(process.env.TELEGRAM_PERSONAL_CHAT_ID);
  return Boolean(
    message.reply_to_message?.from?.username?.toLowerCase() === owner ||
    (Number.isSafeInteger(ownerId) && ownerId > 0 && message.reply_to_message?.from?.id === ownerId)
  );
}

function relevantEvent(update: TelegramUpdate): TelegramEvent | null {
  const message = update.message ?? update.channel_post;
  if (!message?.chat) return null;

  const chatType = message.chat.type;
  const isDirect = chatType === "private";

  // These existing IDs are the explicit monitoring allowlist.
  const monitored = new Set([
    ...envList("TELEGRAM_RELAY_SOURCE_CHAT_ID"),
    ...envList("TELEGRAM_RELAY_DESTINATION_CHAT_ID"),
    ...envList("TELEGRAM_CHAT_ID"),
  ]);
  const isMonitoredGroup = !isDirect && monitored.has(String(message.chat.id));
  if (!isDirect && !isMonitoredGroup) return null;

  const text = (message.text ?? message.caption ?? "").slice(0, 4000);
  const media = mediaFrom(message);
  const isChannel = chatType === "channel";
  const isPurchase = Boolean(media && (isDirect || PURCHASE_TERMS.test(text)));

  // Capture every ordinary message in the private bot chat and every message
  // Telegram delivers from the explicitly allowlisted groups/channels.
  const eventType: TelegramEvent["eventType"] = isPurchase
    ? "purchase_submission"
    : isDirect
      ? "direct_message"
      : isChannel
        ? "channel_submission"
        : "group_message";

  return {
    updateId: update.update_id,
    chatId: message.chat.id,
    chatType,
    chatTitle: message.chat.title ?? message.chat.username ?? null,
    actorUserId: message.from?.id ?? null,
    actorName: safeName([message.from?.first_name, message.from?.last_name].filter(Boolean).join(" ")),
    actorUsername: message.from?.username ?? null,
    messageId: message.message_id,
    eventType,
    mediaType: media?.type ?? null,
    fileId: media?.fileId ?? null,
    fileName: media?.fileName ?? null,
    text: text || null,
    createdAt: new Date(message.date * 1000).toISOString(),
  };
}

async function telegramCall(method: string, body: Record<string, unknown>): Promise<void> {
  const token = process.env.TELEGRAM_TOKEN;
  if (!token) throw new Error("TELEGRAM_TOKEN is not configured.");
  const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error(`Telegram API ${method} failed: ${response.status}`);
}

function html(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch] ?? ch);
}

export async function processTelegramUpdate(update: TelegramUpdate): Promise<void> {
  const message = update.message ?? update.channel_post;
  if (message?.chat.type === "private" && message.text?.startsWith("/")) {
    const command = message.text.split(/\s+/)[0].split("@")[0];
    if (command === "/start") {
      await telegramCall("sendMessage", {
        chat_id: message.chat.id,
        text: "Welcome to Netherworld Castle. This bot receives your messages and media submissions for the castle team. Please do not send sensitive personal information.",
      });
      return;
    }
    if (command === "/id") {
      const configuredOwnerId = Number((process.env.TELEGRAM_PERSONAL_CHAT_ID ?? "").trim());
      const senderId = message.from?.id ?? 0;
      const chatId = message.chat.id;
      const matches = Number.isSafeInteger(configuredOwnerId) && configuredOwnerId > 0 &&
        (senderId === configuredOwnerId || chatId === configuredOwnerId);
      await telegramCall("sendMessage", {
        chat_id: chatId,
        text: [
          `Your Telegram user ID: ${senderId}`,
          `This private chat ID: ${chatId}`,
          `Owner ID configured: ${Number.isSafeInteger(configuredOwnerId) && configuredOwnerId > 0 ? "yes" : "no"}`,
          `Owner ID match: ${matches ? "yes" : "no"}`,
        ].join("\\n"),
      });
      return;
    }
    if (message.chat.type === "private" && command === "/help") {
      await telegramCall("sendMessage", {
        chat_id: message.chat.id,
        text: "Send a message to contact the castle team. Send an image or video with a caption explaining your editing or purchase request. The team will be notified.",
      });
      return;
    }
    if (message.chat.type === "private" && command === "/status") {
      const ownerId = Number((process.env.TELEGRAM_PERSONAL_CHAT_ID ?? "").trim());
      const senderId = message.from?.id ?? 0;
      const chatId = message.chat.id;
      const isOwner = Number.isSafeInteger(ownerId) && ownerId > 0 &&
        (senderId === ownerId || chatId === ownerId);
      if (!isOwner) {
        await telegramCall("sendMessage", {
          chat_id: message.chat.id,
          text: "This command is reserved for the Castle operator.",
        });
        return;
      }
      await telegramCall("sendMessage", {
        chat_id: message.chat.id,
        text: [
          "Netherworld Castle Telegram status",
          `Webhook: online`,
          `Monitored chats configured: ${new Set([...envList("TELEGRAM_RELAY_SOURCE_CHAT_ID"), ...envList("TELEGRAM_RELAY_DESTINATION_CHAT_ID"), ...envList("TELEGRAM_CHAT_ID")]).size}`,
          `Owner notifications: ${Boolean(process.env.TELEGRAM_PERSONAL_CHAT_ID || process.env.TELEGRAM_CHAT_ID) ? "configured" : "not configured"}`,
          `Supabase operations log: ${Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY)) ? "configured" : "not configured"}`,
        ].join("\n"),
      });
      return;
    }
  }

  const event = relevantEvent(update);
  if (!event) return;

  const admin = (await import("@/lib/supabase/admin")).createAdminClient();
  const { data: inserted, error } = await admin.from("telegram_operations_events").upsert({
    update_id: event.updateId,
    chat_id: event.chatId,
    chat_type: event.chatType,
    chat_title: event.chatTitle,
    actor_user_id: event.actorUserId,
    actor_name: event.actorName,
    actor_username: event.actorUsername,
    message_id: event.messageId,
    event_type: event.eventType,
    media_type: event.mediaType,
    telegram_file_id: event.fileId,
    file_name: event.fileName,
    message_text: event.text,
    occurred_at: event.createdAt,
  }, { onConflict: "update_id", ignoreDuplicates: true }).select("id").maybeSingle();
  if (error) throw error;
  if (!inserted) return; // Telegram may retry webhook updates; notify only once.

  const ownerChat = process.env.TELEGRAM_PERSONAL_CHAT_ID || process.env.TELEGRAM_CHAT_ID;
  if (!ownerChat) return;

  const sender = event.actorUsername ? `@${html(event.actorUsername)}` : html(event.actorName);
  const actorIdLine = event.actorUserId ? `\\nUser ID: <code>${event.actorUserId}</code>` : "";
  const mediaLine = event.mediaType ? `\nMedia: <b>${html(event.mediaType)}</b>` : "";
  const textLine = event.text ? `\nMessage: ${html(event.text.slice(0, 1200))}` : "";
  const title = event.eventType === "purchase_submission"
    ? "🛍️ <b>New media / purchase submission</b>"
    : event.chatType === "private"
      ? "📨 <b>New Telegram direct message</b>"
      : event.chatType === "channel"
        ? "📣 <b>New channel message</b>"
        : "👥 <b>New monitored group message</b>";
  const notification = [
    title,
    `From: ${sender}${actorIdLine}`,
    `Chat: ${html(event.chatTitle ?? event.chatType)}`,
    `Chat ID: <code>${event.chatId}</code>`,
    `Message ID: <code>${event.messageId}</code>`,
    mediaLine,
    textLine,
  ].join("\n");

  await telegramCall("sendMessage", {
    chat_id: ownerChat,
    text: notification,
    parse_mode: "HTML",
    disable_web_page_preview: true,
  });

  if (event.mediaType && String(ownerChat) !== String(event.chatId)) {
    try {
      await telegramCall("copyMessage", {
        chat_id: ownerChat,
        from_chat_id: event.chatId,
        message_id: event.messageId,
      });
    } catch (error) {
      // Some source chats restrict copying. Keep the event/file ID recorded for authorized follow-up.
      console.error("NetherSpirit could not copy submitted media to the owner chat:", error);
    }
  }
}
