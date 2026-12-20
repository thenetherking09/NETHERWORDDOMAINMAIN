import type { SupabaseClient } from "@supabase/supabase-js";
import { updateChamberConfigurationAction } from "@/app/castle/administration/realm-actions";

const RANKS = ["commoner", "baron", "viscount", "count", "marquis", "duke", "king", "emperor"];

export async function ChamberOfficePanel({
  supabase,
  message,
  error,
}: {
  supabase: SupabaseClient;
  message?: string;
  error?: string;
}) {
  const [{ data: chambers, error: queryError }, { data: profiles }] = await Promise.all([
    supabase.from("member_chambers").select("id, owner_id, theme_tier, visibility_state, access_policy, rank_requirement, status, updated_at").order("updated_at", { ascending: false }).limit(200),
    supabase.from("profiles").select("id, display_name").eq("visibility_state", "PUBLIC"),
  ]);
  const nameById = new Map((profiles ?? []).map((profile) => [profile.id, profile.display_name]));

  return (
    <section className="administration-panel" aria-labelledby="chamber-office-title">
      <div className="castle-section-heading">
        <div><p className="eyebrow">THIRD FLOOR · ADMIN_CHAMBERS</p><h2 id="chamber-office-title">Chamber Office</h2></div>
        <span className="directory-count">AUTHORIZED OFFICE</span>
      </div>
      <p className="administration-introduction">Manage chamber status and access policy. Chamber appearance tiers never grant rank or authority. Every change is checked by row-level security.</p>
      {message === "chamber-config-saved" ? <p className="auth-message" role="status">Chamber policy saved.</p> : null}
      {error === "invalid-chamber-config" ? <p className="auth-error" role="alert">The chamber configuration is invalid.</p> : null}
      {error === "chamber-config-denied" ? <p className="auth-error" role="alert">The chamber policy could not be saved. Confirm ADMIN_CHAMBERS.</p> : null}
      {queryError ? <p className="auth-error" role="alert">Chambers could not be loaded.</p> : null}

      <div className="chamber-admin-list">
        {(chambers ?? []).map((chamber) => (
          <article className="chamber-admin-row" key={chamber.id}>
            <div>
              <span>{chamber.theme_tier} APPEARANCE · {chamber.owner_id.slice(0, 8)}</span>
              <h3>{nameById.get(chamber.owner_id) ?? "Private Resident"}&apos;s Chamber</h3>
              <p>Updated {new Date(chamber.updated_at).toLocaleString()}</p>
            </div>
            <form action={updateChamberConfigurationAction}>
              <input type="hidden" name="chamberId" value={chamber.id} />
              <label><span>Status</span><select name="status" defaultValue={chamber.status}><option value="ACTIVE">Active</option><option value="LOCKED">Locked</option><option value="ARCHIVED">Archived</option></select></label>
              <label><span>Visibility</span><select name="visibilityState" defaultValue={chamber.visibility_state}><option value="PUBLIC">Public</option><option value="DISCOVERABLE_LOCKED">Discoverable, locked</option></select></label>
              <label><span>Access policy</span><select name="accessPolicy" defaultValue={chamber.access_policy}><option value="OWNER_ONLY">Owner only</option><option value="OWNER_AND_EXPLICIT">Owner and explicit list</option><option value="INVITATION">Invitation</option><option value="PUBLIC">Public</option><option value="CONFIGURED_RANK">Configured rank</option></select></label>
              <label><span>Required rank</span><select name="rankRequirement" defaultValue={chamber.rank_requirement ?? ""}><option value="">No rank requirement</option>{RANKS.map((rank) => <option value={rank} key={rank}>{rank}</option>)}</select></label>
              <button type="submit">Save Chamber</button>
            </form>
          </article>
        ))}
      </div>
    </section>
  );
}
