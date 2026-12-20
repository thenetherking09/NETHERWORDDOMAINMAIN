import type { CSSProperties } from "react";
import Image from "next/image";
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
        <p className="eyebrow">SECOND FLOOR · GALLERY WING</p>
        <h2>Gallery record unavailable</h2>
        <p>The corridor is registered, but its display record could not be loaded.</p>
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
  const { data: assets } = assetIds.length
    ? await supabase
        .from("media_assets")
        .select("id, storage_bucket, storage_path, media_type")
        .in("id", assetIds)
    : { data: [] };
  const assetById = new Map((assets ?? []).map((asset) => [asset.id, asset]));
  const signedUrlById = new Map<string, string>();
  await Promise.all(
    (assets ?? []).map(async (asset) => {
      const { data } = await supabase.storage
        .from(asset.storage_bucket)
        .createSignedUrl(asset.storage_path, 3600);
      if (data?.signedUrl) signedUrlById.set(asset.id, data.signedUrl);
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
          <p className="eyebrow">SECOND FLOOR · PERMANENT COLLECTION</p>
          <h2 id="gallery-corridor-title">{corridor.display_name}</h2>
          <p>
            {corridor.prestige === "HIGHEST"
              ? "The highest distinction in the Gallery Wing. Works displayed here are preserved as part of the Hall of Fame."
              : "A permanent exhibition corridor within the castle's Gallery Wing."}
          </p>
        </div>
        {corridor.prestige === "HIGHEST" ? (
          <span className="gallery-prestige-seal">HALL OF FAME</span>
        ) : null}
      </div>

      {itemsError ? (
        <p className="auth-error" role="alert">
          Gallery items could not be retrieved. Confirm the database access policies.
        </p>
      ) : items && items.length > 0 ? (
        <div className="gallery-item-grid">
          {items.map((item, index) => (
            <article className="gallery-item-card" key={item.id}>
              <div className="gallery-item-art">
                {(() => {
                  const asset = assetById.get(item.media_asset_id);
                  const signedUrl = signedUrlById.get(item.media_asset_id);
                  if (!asset || !signedUrl) {
                    return (
                      <div className="gallery-item-placeholder" aria-label="Media preview unavailable">
                        <span>{String(index + 1).padStart(2, "0")}</span>
                        <span>MEDIA UNAVAILABLE</span>
                      </div>
                    );
                  }
                  return asset.media_type === "VIDEO" ? (
                    <video src={signedUrl} controls preload="metadata" aria-label={item.title} />
                  ) : (
                    <Image
                      src={signedUrl}
                      alt={item.title}
                      width={720}
                      height={480}
                      unoptimized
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
          <h3>The corridor awaits its first exhibition.</h3>
          <p>No works are currently displayed here. The corridor remains open and reserved for its collection.</p>
        </div>
      )}
    </section>
  );
}
