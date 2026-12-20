import type { SupabaseClient } from "@supabase/supabase-js";
import { GALLERY_LOCATION_IDS } from "@/lib/world/locations";
import {
  createGalleryItemAction,
  updateGalleryItemAction,
  uploadGalleryMediaAction,
} from "@/app/castle/administration/gallery-actions";

const messages: Record<string, string> = {
  "media-uploaded": "Media has been added to the castle archive.",
  "exhibit-created": "The exhibit has been placed in its gallery corridor.",
  "exhibit-updated": "The exhibit visibility has been updated.",
};

const errors: Record<string, string> = {
  "invalid-media": "Choose an image or video up to 50 MB and provide a title no longer than 180 characters.",
  "media-upload-failed": "The media upload failed. Confirm the castle-media Storage bucket and its upload policy.",
  "media-record-failed": "The file uploaded but its media record could not be created.",
  "invalid-exhibit": "Check the gallery corridor, media asset and exhibit fields.",
  "media-asset-unavailable": "The selected media asset is unavailable to this authorized office.",
  "exhibit-create-failed": "The exhibit could not be created. Confirm ADMIN_GALLERY.",
  "exhibit-update-failed": "The exhibit visibility could not be updated.",
};

export async function GalleryOfficePanel({
  supabase,
  message,
  error,
}: {
  supabase: SupabaseClient;
  message?: string;
  error?: string;
}) {
  const [
    { data: corridors },
    { data: assets, error: assetsError },
    { data: items, error: itemsError },
  ] = await Promise.all([
    supabase.from("gallery_corridors").select("location_id, display_name, prestige, display_order").order("display_order"),
    supabase.from("media_assets").select("id, title, storage_path, media_type, visibility_state, created_at").eq("storage_bucket", "castle-media").order("created_at", { ascending: false }).limit(100),
    supabase.from("gallery_items").select("id, corridor_id, title, visibility_state, display_order").order("created_at", { ascending: false }).limit(100),
  ]);

  return (
    <section className="administration-panel gallery-office" aria-labelledby="gallery-office-title">
      <div className="castle-section-heading">
        <div>
          <p className="eyebrow">THIRD FLOOR · ADMIN_GALLERY</p>
          <h2 id="gallery-office-title">Gallery Office</h2>
        </div>
        <span className="directory-count">TEN PERMANENT CORRIDORS</span>
      </div>
      <p className="administration-introduction">Upload images and videos to the private castle-media bucket, register them as media assets, then place selected assets into one of the ten permanent gallery corridors.</p>

      {message && messages[message] ? <p className="auth-message" role="status">{messages[message]}</p> : null}
      {error && errors[error] ? <p className="auth-error" role="alert">{errors[error]}</p> : null}

      <div className="gallery-admin-card">
        <h3>Archive New Media</h3>
        <form action={uploadGalleryMediaAction} className="administration-form">
          <label><span>Media title</span><input name="title" maxLength={180} placeholder="Optional display title" /></label>
          <label><span>Image or video file · 50 MB maximum</span><input name="file" type="file" accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm" required /></label>
          <button type="submit" className="auth-button">Upload to Castle Archive</button>
        </form>
      </div>

      <div className="gallery-admin-card">
        <h3>Place an Exhibit</h3>
        {assetsError ? <p className="auth-error" role="alert">Media assets could not be loaded.</p> : null}
        <form action={createGalleryItemAction} className="administration-form">
          <label>
            <span>Gallery corridor</span>
            <select name="corridorId" required defaultValue="">
              <option value="" disabled>Select one of the ten corridors</option>
              {(corridors ?? []).filter((item) => GALLERY_LOCATION_IDS.includes(item.location_id as (typeof GALLERY_LOCATION_IDS)[number])).map((item) => (
                <option value={item.location_id} key={item.location_id}>{item.display_name}{item.prestige === "HIGHEST" ? " · Highest Prestige" : ""}</option>
              ))}
            </select>
          </label>
          <label>
            <span>Media asset</span>
            <select name="mediaAssetId" required defaultValue="">
              <option value="" disabled>Select an archived asset</option>
              {(assets ?? []).map((asset) => (
                <option value={asset.id} key={asset.id}>{asset.title ?? asset.storage_path} · {asset.media_type}</option>
              ))}
            </select>
          </label>
          <label><span>Exhibit title</span><input name="title" maxLength={180} required /></label>
          <label><span>Visibility</span><select name="visibilityState" defaultValue="PUBLIC"><option value="PUBLIC">Public</option><option value="RESTRICTED">Restricted</option><option value="ARCHIVED">Archived</option></select></label>
          <label className="administration-form-wide"><span>Description</span><textarea name="description" rows={3} maxLength={3000} /></label>
          <button type="submit" className="auth-button">Place Exhibit</button>
        </form>
      </div>

      <div className="administration-records">
        <h3>Registered Exhibits</h3>
        {itemsError ? <p className="auth-error" role="alert">Gallery exhibits could not be loaded.</p> : null}
        {(items ?? []).map((item) => (
          <article key={item.id}>
            <span>{item.corridor_id} · EXHIBIT {item.display_order}</span>
            <h4>{item.title}</h4>
            <form action={updateGalleryItemAction} className="gallery-item-admin-form">
              <input type="hidden" name="itemId" value={item.id} />
              <select name="visibilityState" defaultValue={item.visibility_state} aria-label={"Visibility for " + item.title}>
                <option value="PUBLIC">Public</option>
                <option value="RESTRICTED">Restricted</option>
                <option value="ARCHIVED">Archived</option>
              </select>
              <button type="submit">Save Visibility</button>
            </form>
          </article>
        ))}
      </div>
    </section>
  );
}
