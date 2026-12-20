export type TelegramUser = {
  id: number;
  is_bot?: boolean;
  first_name?: string;
  last_name?: string;
  username?: string;
};

export type TelegramChat = {
  id: number;
  type: "private" | "group" | "supergroup" | "channel";
  title?: string;
  username?: string;
};

export type TelegramMedia = {
  type: "photo" | "video" | "document" | "animation" | "audio" | "voice" | "video_note";
  fileId: string;
  fileName?: string;
  mimeType?: string;
};

export type TelegramUpdate = {
  update_id: number;
  message?: {
    message_id: number;
    date: number;
    chat: TelegramChat;
    from?: TelegramUser;
    text?: string;
    caption?: string;
    photo?: Array<{ file_id: string }>;
    video?: { file_id: string; file_name?: string; mime_type?: string };
    document?: { file_id: string; file_name?: string; mime_type?: string };
    animation?: { file_id: string; file_name?: string; mime_type?: string };
    audio?: { file_id: string; file_name?: string; mime_type?: string };
    voice?: { file_id: string };
    video_note?: { file_id: string };
    reply_to_message?: { from?: TelegramUser; text?: string; caption?: string };
    entities?: Array<{ type: string; offset: number; length: number }>;
  };
  channel_post?: TelegramUpdate["message"];
};

export type TelegramEvent = {
  updateId: number;
  chatId: number;
  chatType: TelegramChat["type"];
  chatTitle: string | null;
  actorUserId: number | null;
  actorName: string;
  actorUsername: string | null;
  messageId: number;
  eventType: "direct_message" | "contact" | "purchase_submission" | "group_mention" | "channel_submission" | "group_message";
  mediaType: TelegramMedia["type"] | null;
  fileId: string | null;
  fileName: string | null;
  text: string | null;
  createdAt: string;
};
