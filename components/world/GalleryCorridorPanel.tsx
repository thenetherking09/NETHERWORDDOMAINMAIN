import type { CSSProperties } from "react";
import { GalleryAssetPreview } from "@/components/gallery/GalleryAssetPreview";
import type { SupabaseClient } from "@supabase/supabase-js";

export async function GalleryCorridorPanel({
  supabase,
  locationId,
}: {
  supabase: SupabaseClient;
  locationId: string;
}) {
  const { data: corridor, error: corridorError } = await supabase
    .from("gallery_corridors")
    .select("display_name, primary_accent, secondary_accent, prestige, display_order")
    .eq("location_id", locationId)
    .maybeSingle();

  if (corridorError || !corridor) {
    return (
      <section className="gallery-panel gallery-panel-unavailable">
        <p className="eyebrow">GALLERY · COLLECTIONS</p>
        <h2>Gallery record unavailable</h2>
        <p>This collection&apos;s display record could not be loaded.</p>
      </section>
    );
  }

  const { data: items, error: itemsError } = await supabase
    .from("gallery_items")
    .select("id, media_asset_id, title, description, visibility_state, display_order, created_at")
    .eq("corridor_id", locationId)
    .order("display_order", { ascending: true })
    .order("created_at", { ascending: false });

  const assetIds = (items ?? []).map((item) => item.media_asset_id);
  const { data: assets, error: assetsError } = assetIds.length
    ? await supabase
        .from("media_assets")
        .select("id, storage_bucket, storage_path, media_type, processing_state")
        .in("id", assetIds)
    : { data: [], error: null };
  const assetById = new Map((assets ?? []).map((asset) => [asset.id, asset]));
  const signedUrlById = new Map<string, string>();
  const signedUrlErrors = new Map<string, string>();
  await Promise.all(
    (assets ?? [])
      .filter((asset) => asset.processing_state === "READY")
      .map(async (asset) => {
        const { data, error } = await supabase.storage
          .from(asset.storage_bucket)
          .createSignedUrl(asset.storage_path, 3600);
        if (data?.signedUrl) signedUrlById.set(asset.id, data.signedUrl);
        if (error) signedUrlErrors.set(asset.id, error.message);
      }),
  );

  const style = {
    "--gallery-primary": corridor.primary_accent,
    "--gallery-secondary": corridor.secondary_accent,
  } as CSSProperties;

  return (
    <section
      className={`gallery-panel ${corridor.prestige === "HIGHEST" ? "gallery-panel-prestige" : ""}`}
      style={style}
      aria-labelledby="gallery-corridor-title"
    >
      <div className="gallery-panel-heading">
        <div>
          <p className="eyebrow">GALLERY · PERMANENT COLLECTION</p>
          <h2 id="gallery-corridor-title">{corridor.display_name}</h2>
          <p>
            {corridor.prestige === "HIGHEST"
              ? "The highest distinction in the Gallery. Featured works are preserved in the Hall of Fame."
              : "A permanent collection in your Gallery."}
          </p>
        </div>
        {corridor.prestige === "HIGHEST" ? (
          <span className="gallery-prestige-seal">HALL OF FAME</span>
        ) : null}
      </div>

      {itemsError ? (
        <p className="auth-error" role="alert">
          Gallery items could not be retrieved. Check the gallery_items read policy and database connection.
        </p>
      ) : assetsError ? (
        <p className="auth-error" role="alert">
          Gallery entries were found, but their media records could not be retrieved. Check the media_assets read policy.
        </p>
      ) : items && items.length > 0 ? (
        <div className="gallery-item-grid">
          {items.map((item, index) => (
            <article className="gallery-item-card" key={item.id}>
              <div className="gallery-item-art">
                {(() => {
                  const asset = assetById.get(item.media_asset_id);
                  const signedUrl = signedUrlById.get(item.media_asset_id);
                  if (!asset) {
                    return (
                      <div className="gallery-item-placeholder" role="img" aria-label="Media record unavailable">
                        <span>MEDIA RECORD MISSING</span>
                        <small>The exhibit points to a media asset that no longer exists.</small>
                      </div>
                    );
                  }
                  if (asset.processing_state !== "READY") {
                    return (
                      <div className="gallery-item-placeholder" role="status">
                        <span>MEDIA PROCESSING</span>
                        <small>This exhibit is not ready to preview yet.</small>
                      </div>
                    );
                  }
                  if (!signedUrl) {
                    return (
                      <div className="gallery-item-placeholder" role="img" aria-label="Media preview unavailable">
                        <span>PREVIEW UNAVAILABLE</span>
                        <small>{signedUrlErrors.has(asset.id)
                          ? "Storage could not create a preview link. Check the object path and Storage read policy."
                          : "No preview link was returned for this media file."}</small>
                      </div>
                    );
                  }
                  return (
                    <GalleryAssetPreview
                      src={signedUrl}
                      alt={item.title}
                      mediaType={asset.media_type === "VIDEO" ? "VIDEO" : "IMAGE"}
                    />
                  );
                })()}
              </div>
              <div className="gallery-item-copy">
                <span className="gallery-item-number">EXHIBIT {String(index + 1).padStart(2, "0")}</span>
                <h3>{item.title}</h3>
                {item.description ? <p>{item.description}</p> : null}
                {item.visibility_state !== "PUBLIC" ? (
                  <span className="gallery-item-status">{item.visibility_state}</span>
                ) : null}
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="gallery-empty-state">
          <span className="gallery-empty-mark" aria-hidden="true">✧</span>
          <h3>This collection awaits its first exhibition.</h3>
          <p>No works are currently displayed here. This collection is ready for its first works.</p>
        </div>
      )}
    </section>
  );
}
