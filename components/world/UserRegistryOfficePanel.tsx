import type { SupabaseClient } from "@supabase/supabase-js";
import { updateMemberAccountStatusAction } from "@/app/castle/administration/realm-actions";

export async function UserRegistryOfficePanel({
  supabase,
}: {
  supabase: SupabaseClient;
}) {
  const [{ data: profiles, error }, { data: titles }] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, display_name, signet, account_status, visibility_state, joined_at")
      .order("joined_at", { ascending: false })
      .limit(500),
    supabase
      .from("member_titles")
      .select("member_id, rank_code, title_code, title_gender")
      .eq("is_current", true),
  ]);

  const titleByMember = new Map((titles ?? []).map((title) => [title.member_id, title]));
  const statusCounts = new Map<string, number>();
  for (const profile of profiles ?? []) statusCounts.set(profile.account_status, (statusCounts.get(profile.account_status) ?? 0) + 1);

  return (
    <section className="administration-panel" aria-labelledby="user-registry-office-title">
      <div className="castle-section-heading">
        <div><p className="eyebrow">THIRD FLOOR · ADMIN_USERS</p><h2 id="user-registry-office-title">User Registry Office</h2></div>
        <span className="directory-count">AUTHORIZED OFFICE</span>
      </div>
      <p className="administration-introduction">A private operational registry. Account status, rank, title, permissions and chamber access remain separate records.</p>
      <div className="user-registry-summary">
        {["ACTIVE", "SUSPENDED", "BANNED"].map((status) => <div key={status}><span>{status}</span><strong>{statusCounts.get(status) ?? 0}</strong></div>)}
      </div>
      {error ? <p className="auth-error" role="alert">Member records could not be loaded.</p> : null}
      <div className="user-registry-list">
        {(profiles ?? []).map((profile) => {
          const title = titleByMember.get(profile.id);
          return (
            <article key={profile.id}>
              <div>
                <span>{profile.account_status} · {profile.visibility_state} · {profile.id.slice(0, 8)}</span>
                <h3>{profile.display_name}</h3>
                <p>{title ? title.title_code : "COMMONER"} · joined {new Date(profile.joined_at).toLocaleDateString()}</p>
              </div>
              <div className="user-registry-actions">
                {profile.signet ? <span className="user-registry-signet">{profile.signet}</span> : null}
                {title?.rank_code === "emperor" && title.title_gender === "male" ? (
                  <span className="user-registry-protected">PERMANENT EMPEROR</span>
                ) : (
                  <form action={updateMemberAccountStatusAction}>
                    <input type="hidden" name="memberId" value={profile.id} />
                    <select name="accountStatus" defaultValue={profile.account_status} aria-label={"Account status for " + profile.display_name}>
                      <option value="ACTIVE">Active</option>
                      <option value="SUSPENDED">Suspended</option>
                      <option value="BANNED">Banned</option>
                    </select>
                    <input name="reason" maxLength={500} placeholder="Reason (optional)" aria-label="Reason for status change" />
                    <button type="submit">Update Status</button>
                  </form>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
