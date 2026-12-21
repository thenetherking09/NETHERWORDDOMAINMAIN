"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { createClient } from "@/lib/supabase/client";

type MessageType = "TEXT" | "IMAGE" | "VIDEO" | "VOICE" | "FILE";
type MessageRow = {
  id: string;
  sender_id: string;
  recipient_id: string;
  message_type: MessageType;
  body: string | null;
  attachment_path: string | null;
  attachment_name: string | null;
  attachment_mime_type: string | null;
  created_at: string;
  signedUrl?: string;
};

const MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024;
const ALLOWED_TYPES = new Set([
  "image/jpeg", "image/png", "image/webp", "image/gif",
  "video/mp4", "video/webm",
  "audio/webm", "audio/ogg", "audio/mp4", "audio/mpeg", "audio/wav",
  "application/pdf", "text/plain",
]);

function attachmentKind(file: File): MessageType {
  if (file.type.startsWith("image/")) return "IMAGE";
  if (file.type.startsWith("video/")) return "VIDEO";
  if (file.type.startsWith("audio/")) return "VOICE";
  return "FILE";
}

export function ContactConversation({
  memberId,
  contactId,
  contactName,
}: {
  memberId: string;
  contactId: string;
  contactName: string;
}) {
  const supabase = createClient();
  const [messages, setMessages] = useState<MessageRow[]>([]);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [recording, setRecording] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const loadMessages = useCallback(async () => {
    const { data, error: queryError } = await supabase
      .from("contact_messages")
      .select("id,sender_id,recipient_id,message_type,body,attachment_path,attachment_name,attachment_mime_type,created_at")
      .or(`and(sender_id.eq.${memberId},recipient_id.eq.${contactId}),and(sender_id.eq.${contactId},recipient_id.eq.${memberId})`)
      .order("created_at", { ascending: true })
      .limit(300);

    if (queryError) {
      setError("Messages could not be loaded. Check that the Contacts messaging migration has been applied.");
      return;
    }

    const rows = (data ?? []) as MessageRow[];
    const withUrls = await Promise.all(rows.map(async (message) => {
      if (!message.attachment_path) return message;
      const { data: signed } = await supabase.storage
        .from("contact-media")
        .createSignedUrl(message.attachment_path, 60 * 60);
      return { ...message, signedUrl: signed?.signedUrl };
    }));
    setMessages(withUrls);
    setError("");
    requestAnimationFrame(() => bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }));
  }, [contactId, memberId, supabase]);

  useEffect(() => {
    void loadMessages();
    const channel = supabase
      .channel(`contacts-${memberId}-${contactId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "contact_messages" }, () => {
        void loadMessages();
      })
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
      streamRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, [loadMessages, memberId, contactId, supabase]);

  async function sendText(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const message = body.trim();
    if (!message || busy) return;
    setBusy(true);
    setError("");
    const { error: insertError } = await supabase.from("contact_messages").insert({
      sender_id: memberId,
      recipient_id: contactId,
      message_type: "TEXT",
      body: message,
    });
    setBusy(false);
    if (insertError) {
      setError("Your message was not sent. Confirm that you are still connected.");
      return;
    }
    setBody("");
    await loadMessages();
  }

  async function sendAttachment(file: File, forcedType?: MessageType) {
    if (busy) return;
    if (!ALLOWED_TYPES.has(file.type) || file.size < 1 || file.size > MAX_ATTACHMENT_BYTES) {
      setError("This file type is not supported, or it exceeds the 20 MB limit.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    const extension = file.name.includes(".") ? file.name.split(".").pop()?.replace(/[^a-zA-Z0-9]/g, "").slice(0, 8) : "bin";
    const path = `${memberId}/${crypto.randomUUID()}.${extension || "bin"}`;
    const { error: uploadError } = await supabase.storage
      .from("contact-media")
      .upload(path, file, { contentType: file.type, upsert: false });
    if (uploadError) {
      setBusy(false);
      setError("The attachment could not be uploaded. Check the Contacts media migration and storage policies.");
      return;
    }

    const kind = forcedType ?? attachmentKind(file);
    const { error: insertError } = await supabase.from("contact_messages").insert({
      sender_id: memberId,
      recipient_id: contactId,
      message_type: kind,
      attachment_path: path,
      attachment_name: file.name.slice(0, 255),
      attachment_mime_type: file.type,
      attachment_size_bytes: file.size,
    });
    if (insertError) {
      await supabase.storage.from("contact-media").remove([path]);
      setBusy(false);
      setError("The attachment uploaded but could not be added to this conversation.");
      return;
    }
    setBusy(false);
    setNotice(kind === "VOICE" ? "Voice message sent." : "Attachment sent.");
    await loadMessages();
  }

  async function startRecording() {
    setError("");
    setNotice("");
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError("Voice recording is not supported by this browser.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mimeType = ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/mp4"]
        .find((type) => MediaRecorder.isTypeSupported(type));
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      recorderRef.current = recorder;
      chunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || "audio/webm" });
        const extension = blob.type.includes("ogg") ? "ogg" : blob.type.includes("mp4") ? "m4a" : "webm";
        const file = new File([blob], `voice-message.${extension}`, { type: blob.type });
        stream.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
        setRecording(false);
        if (file.size > 0) void sendAttachment(file, "VOICE");
      };
      recorder.start();
      setRecording(true);
    } catch {
      setError("Microphone access was denied or is unavailable. Allow microphone access and try again.");
    }
  }

  function stopRecording() {
    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
  }

  return (
    <section className="contact-chat" aria-label={`Conversation with ${contactName}`}>
      <div className="contact-chat-heading">
        <div>
          <p className="eyebrow">PRIVATE CONVERSATION</p>
          <h2>{contactName}</h2>
          <p>Messages and attachments are visible only to the two connected members.</p>
        </div>
        <a href="/contacts" className="contact-chat-back">All contacts</a>
      </div>

      <div className="contact-message-list" aria-live="polite">
        {messages.length ? messages.map((message) => {
          const mine = message.sender_id === memberId;
          return (
            <article className={`contact-message ${mine ? "is-mine" : "is-theirs"}`} key={message.id}>
              <div className="contact-message-bubble">
                {message.message_type === "IMAGE" && message.signedUrl ? (
                  <a href={message.signedUrl} target="_blank" rel="noreferrer">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={message.signedUrl} alt={message.attachment_name ?? "Shared image"} />
                  </a>
                ) : null}
                {message.message_type === "VIDEO" && message.signedUrl ? (
                  <video src={message.signedUrl} controls preload="metadata" />
                ) : null}
                {message.message_type === "VOICE" && message.signedUrl ? (
                  <audio src={message.signedUrl} controls preload="metadata" />
                ) : null}
                {message.message_type === "FILE" && message.signedUrl ? (
                  <a href={message.signedUrl} target="_blank" rel="noreferrer" download={message.attachment_name ?? true}>
                    {message.attachment_name ?? "Download attachment"}
                  </a>
                ) : null}
                {message.body ? <p>{message.body}</p> : null}
                <time dateTime={message.created_at}>
                  {new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(message.created_at))}
                </time>
              </div>
            </article>
          );
        }) : (
          <div className="contact-chat-empty">
            <span aria-hidden="true">✧</span>
            <h3>Begin your conversation</h3>
            <p>Send a message, share an image or file, or record a voice message.</p>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {error ? <p className="auth-error" role="alert">{error}</p> : null}
      {notice ? <p className="auth-message" role="status">{notice}</p> : null}

      <form className="contact-composer" onSubmit={sendText}>
        <textarea
          value={body}
          onChange={(event) => setBody(event.target.value)}
          maxLength={4000}
          rows={2}
          placeholder="Write a message…"
          aria-label="Message"
        />
        <div className="contact-composer-actions">
          <label className="contact-attach-button">
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,audio/webm,audio/ogg,audio/mp4,audio/mpeg,audio/wav,application/pdf,text/plain"
              disabled={busy || recording}
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void sendAttachment(file);
                event.currentTarget.value = "";
              }}
            />
            <span>Attach image / file</span>
          </label>
          {recording ? (
            <button type="button" className="contact-record-button is-recording" onClick={stopRecording}>Stop recording</button>
          ) : (
            <button type="button" className="contact-record-button" disabled={busy} onClick={() => void startRecording()}>Record voice</button>
          )}
          <button type="submit" disabled={busy || !body.trim()}>{busy ? "Sending…" : "Send message"}</button>
        </div>
        <p className="contact-composer-help">Images, video, audio and documents up to 20 MB. Voice recording requires microphone permission and a secure HTTPS connection.</p>
      </form>
    </section>
  );
}
