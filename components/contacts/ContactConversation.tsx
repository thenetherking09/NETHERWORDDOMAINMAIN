"use client";

import Link from "next/link";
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
  read_at: string | null;
  signedUrl?: string;
};

const PAGE_SIZE = 50;
const MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024;
const MAX_RECORDING_SECONDS = 120;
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

function mergeMessages(current: MessageRow[], incoming: MessageRow[]) {
  const byId = new Map(current.map((message) => [message.id, message]));
  for (const message of incoming) byId.set(message.id, { ...byId.get(message.id), ...message });
  return [...byId.values()].sort((a, b) => a.created_at.localeCompare(b.created_at));
}

function formatRecordingTime(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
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
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [hasEarlierMessages, setHasEarlierMessages] = useState(false);
  const [loadingEarlier, setLoadingEarlier] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const discardRecordingRef = useRef(false);
  const recordingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordingStartedAtRef = useRef(0);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const signAttachments = useCallback(async (rows: MessageRow[]) => {
    return Promise.all(rows.map(async (message) => {
      if (!message.attachment_path) return message;
      const { data: signed, error: signedError } = await supabase.storage
        .from("contact-media")
        .createSignedUrl(message.attachment_path, 15 * 60);
      return { ...message, signedUrl: signedError ? undefined : signed?.signedUrl };
    }));
  }, [supabase]);

  const markIncomingAsRead = useCallback(async (rows: MessageRow[]) => {
    const unreadIds = rows
      .filter((message) => message.sender_id === contactId && message.recipient_id === memberId && !message.read_at)
      .map((message) => message.id);
    if (!unreadIds.length) return;
    const { error: readError } = await supabase
      .from("contact_messages")
      .update({ read_at: new Date().toISOString() })
      .in("id", unreadIds);
    if (readError) setNotice("Messages loaded. Read receipts could not be updated.");
  }, [contactId, memberId, supabase]);

  const loadLatestMessages = useCallback(async () => {
    const { data, error: queryError } = await supabase
      .from("contact_messages")
      .select("id,sender_id,recipient_id,message_type,body,attachment_path,attachment_name,attachment_mime_type,created_at,read_at")
      .or(`and(sender_id.eq.${memberId},recipient_id.eq.${contactId}),and(sender_id.eq.${contactId},recipient_id.eq.${memberId})`)
      .order("created_at", { ascending: false })
      .limit(PAGE_SIZE);

    if (queryError) {
      setError("Messages could not be loaded. Apply the Contacts messaging SQL migration, then try again.");
      return;
    }

    const latest = ((data ?? []) as MessageRow[]).reverse();
    await markIncomingAsRead(latest);
    const withUrls = await signAttachments(latest);
    setMessages((current) => mergeMessages(current, withUrls));
    setHasEarlierMessages(latest.length === PAGE_SIZE);
    setError("");
    requestAnimationFrame(() => bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }));
  }, [contactId, markIncomingAsRead, memberId, signAttachments, supabase]);

  const loadEarlierMessages = useCallback(async () => {
    const oldest = messages[0]?.created_at;
    if (!oldest || loadingEarlier || !hasEarlierMessages) return;
    setLoadingEarlier(true);
    const { data, error: queryError } = await supabase
      .from("contact_messages")
      .select("id,sender_id,recipient_id,message_type,body,attachment_path,attachment_name,attachment_mime_type,created_at,read_at")
      .or(`and(sender_id.eq.${memberId},recipient_id.eq.${contactId}),and(sender_id.eq.${contactId},recipient_id.eq.${memberId})`)
      .lt("created_at", oldest)
      .order("created_at", { ascending: false })
      .limit(PAGE_SIZE);

    if (queryError) {
      setError("Earlier messages could not be loaded.");
      setLoadingEarlier(false);
      return;
    }

    const earlier = ((data ?? []) as MessageRow[]).reverse();
    await markIncomingAsRead(earlier);
    const withUrls = await signAttachments(earlier);
    setMessages((current) => mergeMessages(current, withUrls));
    setHasEarlierMessages(earlier.length === PAGE_SIZE);
    setLoadingEarlier(false);
    setError("");
  }, [contactId, hasEarlierMessages, loadingEarlier, markIncomingAsRead, memberId, messages, signAttachments, supabase]);

  useEffect(() => {
    queueMicrotask(() => { void loadLatestMessages(); });
    const channel = supabase
      .channel(`contacts-${memberId}-${contactId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "contact_messages" }, () => {
        void loadLatestMessages();
      })
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
      if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
      discardRecordingRef.current = true;
      if (recorderRef.current?.state === "recording") recorderRef.current.stop();
      streamRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, [loadLatestMessages, memberId, contactId, supabase]);

  async function sendText(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const message = body.trim();
    if (!message || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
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
    await loadLatestMessages();
  }

  async function sendAttachment(file: File, forcedType?: MessageType) {
    if (busy) return;
    const mimeType = file.type.split(";")[0].trim().toLowerCase();
    if (!ALLOWED_TYPES.has(mimeType) || file.size < 1 || file.size > MAX_ATTACHMENT_BYTES) {
      setError("This file type is not supported, or it exceeds the 20 MB limit.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    const extension = file.name.includes(".")
      ? file.name.split(".").pop()?.replace(/[^a-zA-Z0-9]/g, "").slice(0, 8)
      : "bin";
    const path = `${memberId}/${crypto.randomUUID()}.${extension || "bin"}`;
    const { error: uploadError } = await supabase.storage
      .from("contact-media")
      .upload(path, file, { contentType: mimeType, upsert: false });
    if (uploadError) {
      setBusy(false);
      setError("The attachment could not be uploaded. Apply the Contacts media SQL migration and check storage access.");
      return;
    }

    const kind = forcedType ?? attachmentKind(file);
    const { error: insertError } = await supabase.from("contact_messages").insert({
      sender_id: memberId,
      recipient_id: contactId,
      message_type: kind,
      attachment_path: path,
      attachment_name: file.name.slice(0, 255),
      attachment_mime_type: mimeType,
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
    await loadLatestMessages();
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
      discardRecordingRef.current = false;
      recordingStartedAtRef.current = Date.now();
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        const shouldDiscard = discardRecordingRef.current;
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || "audio/webm" });
        const extension = blob.type.includes("ogg") ? "ogg" : blob.type.includes("mp4") ? "m4a" : "webm";
        const normalizedMimeType = blob.type.split(";")[0].trim().toLowerCase();
        const file = new File([blob], `voice-message.${extension}`, { type: normalizedMimeType });
        stream.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
        if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
        recordingTimerRef.current = null;
        setRecording(false);
        setRecordingSeconds(0);
        if (!shouldDiscard && file.size > 0) void sendAttachment(file, "VOICE");
      };
      recorder.start();
      setRecording(true);
      setRecordingSeconds(0);
      recordingTimerRef.current = setInterval(() => {
        const elapsed = Math.floor((Date.now() - recordingStartedAtRef.current) / 1000);
        setRecordingSeconds(elapsed);
        if (elapsed >= MAX_RECORDING_SECONDS && recorder.state === "recording") recorder.stop();
      }, 250);
    } catch {
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      setError("Microphone access was denied or is unavailable. Allow microphone access and try again.");
    }
  }

  function stopRecording() {
    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
  }

  function cancelRecording() {
    discardRecordingRef.current = true;
    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
    setNotice("Voice recording discarded.");
  }

  return (
    <section className="contact-chat" aria-label={`Conversation with ${contactName}`}>
      <div className="contact-chat-heading">
        <div>
          <p className="eyebrow">PRIVATE CONVERSATION</p>
          <h2>{contactName}</h2>
          <p>Messages and attachments are visible only to the two connected members.</p>
        </div>
        <Link href="/contacts" className="contact-chat-back">All contacts</Link>
      </div>

      <div className="contact-message-list" aria-live="polite">
        {hasEarlierMessages ? (
          <button type="button" className="contact-load-earlier" disabled={loadingEarlier} onClick={() => void loadEarlierMessages()}>
            {loadingEarlier ? "Loading…" : "Load earlier messages"}
          </button>
        ) : null}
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
                {mine && message.read_at ? <span className="contact-message-seen">Seen</span> : null}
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
            <>
              <span className="contact-recording-timer" role="status">Recording {formatRecordingTime(recordingSeconds)} / 2:00</span>
              <button type="button" className="contact-record-button is-recording" onClick={stopRecording}>Send voice</button>
              <button type="button" className="contact-record-cancel" onClick={cancelRecording}>Cancel</button>
            </>
          ) : (
            <button type="button" className="contact-record-button" disabled={busy} onClick={() => void startRecording()}>Record voice</button>
          )}
          <button type="submit" disabled={busy || !body.trim()}>{busy ? "Sending…" : "Send message"}</button>
        </div>
        <p className="contact-composer-help">Images, video, audio and documents up to 20 MB. Voice messages are limited to 2 minutes. Recording requires microphone permission and a secure HTTPS connection.</p>
      </form>
    </section>
  );
}
