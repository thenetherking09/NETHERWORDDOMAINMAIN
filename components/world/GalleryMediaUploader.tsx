"use client";

import { useState, type FormEvent } from "react";
import { createClient } from "@/lib/supabase/client";
import { uploadGalleryMediaAction } from "@/app/castle/administration/gallery-actions";

const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "video/mp4",
  "video/webm",
]);

export function GalleryMediaUploader() {
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (!file || !ALLOWED_MIME_TYPES.has(file.type) || file.size < 1 || file.size > 50 * 1024 * 1024) {
      setError("Choose a supported image or video up to 50 MB.");
      return;
    }
    if (title.trim().length > 180) {
      setError("The media title must be 180 characters or fewer.");
      return;
    }

    setBusy(true);
    const supabase = createClient();
    const { data: claimsData } = await supabase.auth.getClaims();
    const ownerId = claimsData?.claims?.sub;
    if (!ownerId) {
      setBusy(false);
      setError("Your signet session has expired. Sign in again.");
      return;
    }

    const safeName = file.name.normalize("NFKD").replace(/[^a-zA-Z0-9._-]/g, "-").slice(0, 90) || "castle-media";
    const storagePath = ownerId + "/" + crypto.randomUUID() + "-" + safeName;
    const { error: uploadError } = await supabase.storage
      .from("castle-media")
      .upload(storagePath, file, { contentType: file.type, upsert: false });

    if (uploadError) {
      setBusy(false);
      setError(uploadError.message);
      return;
    }

    const formData = new FormData();
    formData.set("storagePath", storagePath);
    formData.set("title", title.trim());
    formData.set("mimeType", file.type);
    formData.set("sizeBytes", String(file.size));
    formData.set("originalName", file.name);
    await uploadGalleryMediaAction(formData);
  }

  return (
    <form onSubmit={submit} className="gallery-media-uploader">
      <label>
        <span>Media title</span>
        <input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={180} placeholder="Optional display title" />
      </label>
      <label>
        <span>Image or video file · 50 MB maximum</span>
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm"
          required
          onChange={(event) => setFile(event.target.files?.[0] ?? null)}
        />
      </label>
      {file ? <p className="gallery-upload-file">{file.name} · {(file.size / (1024 * 1024)).toFixed(1)} MB</p> : null}
      {error ? <p className="auth-error" role="alert">{error}</p> : null}
      <button type="submit" className="auth-button" disabled={busy}>
        {busy ? "Uploading…" : "Upload to Castle Archive"}
      </button>
    </form>
  );
}
