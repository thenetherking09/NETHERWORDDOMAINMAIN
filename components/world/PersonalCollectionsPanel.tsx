import type { SupabaseClient } from "@supabase/supabase-js";
import { createSavedCollectionAction } from "@/app/castle/archive/actions";

export async function PersonalCollectionsPanel({
  supabase,
  memberId,
  message,
  error,
}: {
  supabase: SupabaseClient;
  memberId: string;
  message?: string;
  error?: string;
}) {
  const { data: collections, error: queryError } = await supabase
    .from("saved_collections")
    .select("id, name, description, visibility_state, created_at")
    .eq("owner_id", memberId)
    .order("created_at", { ascending: false });

  const collectionIds = (collections ?? []).map((item) => item.id);
  const { data: items } = collectionIds.length
    ? await supabase
        .from("collection_items")
        .select("id, collection_id, media_asset_id, note")
        .in("collection_id", collectionIds)
    : { data: [] };

  const itemCounts = new Map<string, number>();
  for (const item of items ?? []) itemCounts.set(item.collection_id, (itemCounts.get(item.collection_id) ?? 0) + 1);

  return (
    <section className="collections-panel" aria-labelledby="collections-title">
      <div className="castle-section-heading">
        <div>
          <p className="eyebrow">BASEMENT · PRIVATE COLLECTIONS</p>
          <h2 id="collections-title">Saved Collections</h2>
        </div>
        <span className="directory-count">{collections?.length ?? 0} COLLECTIONS</span>
      </div>

      {message === "collection-created" ? <p className="auth-message" role="status">Your collection has been created.</p> : null}
      {error === "invalid-collection" ? <p className="auth-error" role="alert">Check the collection name and description lengths.</p> : null}
      {error === "collection-save-failed" ? <p className="auth-error" role="alert">The collection could not be created.</p> : null}
      {queryError ? <p className="auth-error" role="alert">Your collections could not be loaded.</p> : null}

      <form action={createSavedCollectionAction} className="collection-create-form">
        <label>
          <span>Collection name</span>
          <input name="name" maxLength={100} required placeholder="A name for this collection" />
        </label>
        <label>
          <span>Description</span>
          <input name="description" maxLength={1000} placeholder="Optional description" />
        </label>
        <label>
          <span>Visibility</span>
          <select name="visibilityState" defaultValue="PRIVATE">
            <option value="PRIVATE">Private</option>
            <option value="PUBLIC">Public</option>
          </select>
        </label>
        <button className="auth-button" type="submit">Create Collection</button>
      </form>

      {collections?.length ? (
        <div className="collection-grid">
          {collections.map((collection) => (
            <article className="collection-card" key={collection.id}>
              <span className="collection-card-mark" aria-hidden="true">✧</span>
              <span className="collection-card-visibility">{collection.visibility_state}</span>
              <h3>{collection.name}</h3>
              {collection.description ? <p>{collection.description}</p> : null}
              <span className="collection-card-count">{itemCounts.get(collection.id) ?? 0} SAVED ITEMS</span>
            </article>
          ))}
        </div>
      ) : (
        <div className="collection-empty-state">
          <h3>Your shelves await their first collection.</h3>
          <p>Create a private or public collection. Saved media items can be added when the castle media archive is connected.</p>
        </div>
      )}
    </section>
  );
}
