import type { SupabaseClient } from "@supabase/supabase-js";
import { updateCommunitySpaceAction } from "@/app/castle/administration/community-oracle-actions";

export async function CommunityOfficePanel({
  supabase,
  message,
  error,
}: {
  supabase: SupabaseClient;
  message?: string;
  error?: string;
}) {
  const { data: spaces, error: queryError } = await supabase
    .from("community_spaces")
    .select("id, slug, display_name, description, visibility_state, status, location_id")
    .order("display_name");

  return (
    <section className="administration-panel" aria-labelledby="community-office-title">
      <div className="castle-section-heading">
        <div>
          <p className="eyebrow">THIRD FLOOR · ADMIN_COMMUNITY</p>
          <h2 id="community-office-title">Community Office</h2>
        </div>
        <span className="directory-count">AUTHORIZED OFFICE</span>
      </div>
      <p className="administration-introduction">Manage community space availability and visibility. These controls do not change a member&apos;s title, rank or personal chamber access.</p>
      {message === "community-config-saved" ? <p className="auth-message" role="status">Community space settings saved.</p> : null}
      {error === "invalid-community-config" ? <p className="auth-error" role="alert">The space settings are invalid.</p> : null}
      {error === "community-config-denied" ? <p className="auth-error" role="alert">The community configuration could not be saved. Confirm ADMIN_COMMUNITY.</p> : null}
      {queryError ? <p className="auth-error" role="alert">Community spaces could not be loaded.</p> : null}
      <div className="community-admin-list">
        {(spaces ?? []).map((space) => (
          <article className="community-admin-row" key={space.id}>
            <div>
              <span>{space.slug} · {space.location_id ?? "UNASSIGNED"}</span>
              <h3>{space.display_name}</h3>
              {space.description ? <p>{space.description}</p> : null}
            </div>
            <form action={updateCommunitySpaceAction}>
              <input type="hidden" name="spaceId" value={space.id} />
              <label>
                <span>Status</span>
                <select name="status" defaultValue={space.status}>
                  <option value="ACTIVE">Active</option>
                  <option value="LOCKED">Locked</option>
                  <option value="ARCHIVED">Archived</option>
                </select>
              </label>
              <label>
                <span>Visibility</span>
                <select name="visibilityState" defaultValue={space.visibility_state}>
                  <option value="PUBLIC">Public</option>
                  <option value="INVITATION">Invitation</option>
                  <option value="RESTRICTED">Restricted</option>
                </select>
              </label>
              <button type="submit">Save Space</button>
            </form>
          </article>
        ))}
      </div>
    </section>
  );
}
