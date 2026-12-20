import type { SupabaseClient } from "@supabase/supabase-js";
import { getActivePermissionGrants } from "@/lib/world/server-access";
import {
  setMemberPermissionAction,
  setRankChallengeModeAction,
} from "@/app/castle/administration/realm-control-actions";

const messages: Record<string, string> = {
  "rank-mode-saved": "Rank challenge mode has been updated.",
  "permission-change-saved": "The administrative permission record has been updated.",
};

const errors: Record<string, string> = {
  "invalid-rank-mode": "Choose one of the supported rank challenge modes.",
  "rank-mode-denied": "Only the verified Emperor may change rank challenge mode.",
  "invalid-permission": "Choose a valid member, permission and future expiry.",
  "permission-change-denied": "The permission change was denied. Only the verified Emperor may delegate administrative permissions.",
};

export async function RealmControlPanel({
  supabase,
  sovereign,
  message,
  error,
}: {
  supabase: SupabaseClient;
  sovereign: boolean;
  message?: string;
  error?: string;
}) {
  const [
    { data: settings, error: settingsError },
    { data: profiles },
    { data: permissions },
    { data: grants },
  ] = await Promise.all([
    supabase.from("realm_settings").select("rank_challenge_mode, default_transition_mode, ambient_audio_default, updated_at").eq("singleton", true).maybeSingle(),
    sovereign
      ? supabase.from("profiles").select("id, display_name, account_status").eq("account_status", "ACTIVE").order("display_name").limit(500)
      : Promise.resolve({ data: [] }),
    sovereign
      ? supabase.from("permission_catalog").select("permission_code, description, permission_group").eq("enabled", true).order("permission_code")
      : Promise.resolve({ data: [] }),
    sovereign
      ? supabase.from("member_permissions").select("id, member_id, permission_code, reason, expires_at").eq("granted", true).is("revoked_at", null).order("granted_at", { ascending: false })
      : Promise.resolve({ data: [] }),
  ]);

  const profileById = new Map((profiles ?? []).map((profile) => [profile.id, profile.display_name]));
  const activeGrants = getActivePermissionGrants<{ id: string; member_id: string; permission_code: string; reason: string | null; expires_at: string | null }>(grants);

  return (
    <section className="administration-panel realm-control-panel" aria-labelledby="realm-control-title">
      <div className="castle-section-heading">
        <div><p className="eyebrow">THIRD FLOOR · REALM CONTROL</p><h2 id="realm-control-title">Realm Control</h2></div>
        <span className="directory-count">{sovereign ? "SOVEREIGN AUTHORITY" : "ADMIN_SYSTEM"}</span>
      </div>
      <p className="administration-introduction">Rank, title, permission, chamber access and sovereign authority are separate systems. Administrative permissions never promote a member or grant sovereign authority.</p>

      {message && messages[message] ? <p className="auth-message" role="status">{messages[message]}</p> : null}
      {error && errors[error] ? <p className="auth-error" role="alert">{errors[error]}</p> : null}
      {settingsError || !settings ? <p className="auth-error" role="alert">Realm settings are unavailable.</p> : (
        <div className="realm-settings-card">
          <div>
            <span>RANK CHALLENGE MODE</span>
            <h3>{settings.rank_challenge_mode}</h3>
            <p>Default is OFF. Only the Emperor may change this setting.</p>
          </div>
          {sovereign ? (
            <form action={setRankChallengeModeAction}>
              <label>
                <span>Challenge mode</span>
                <select name="mode" defaultValue={settings.rank_challenge_mode}>
                  <option value="OFF">OFF</option>
                  <option value="EMPEROR_ONLY">EMPEROR_ONLY</option>
                  <option value="APPROVAL_REQUIRED">APPROVAL_REQUIRED</option>
                  <option value="AUTOMATIC">AUTOMATIC</option>
                </select>
              </label>
              <button type="submit" className="auth-button">Save Rank Challenge Mode</button>
            </form>
          ) : (
            <p className="administration-restricted-note">This setting is visible but cannot be changed by delegated administrators.</p>
          )}
        </div>
      )}

      {sovereign ? (
        <>
          <div className="realm-permission-grant">
            <h3>Delegate an Administrative Permission</h3>
            <p>Delegation does not change the member&apos;s title, floor, chamber or sovereign status. The Emperor remains the sole authority for these assignments.</p>
            <form action={setMemberPermissionAction} className="administration-form">
              <label><span>Active member</span><select name="memberId" defaultValue="" required><option value="" disabled>Select a member</option>{(profiles ?? []).map((profile) => <option value={profile.id} key={profile.id}>{profile.display_name}</option>)}</select></label>
              <label><span>Permission</span><select name="permissionCode" defaultValue="" required><option value="" disabled>Select permission</option>{(permissions ?? []).map((permission) => <option value={permission.permission_code} key={permission.permission_code}>{permission.permission_code} · {permission.description}</option>)}</select></label>
              <label><span>Expiry · optional</span><input type="datetime-local" name="expiresAt" /></label>
              <label><span>Reason</span><input name="reason" maxLength={500} /></label>
              <input type="hidden" name="granted" value="true" />
              <button className="auth-button" type="submit">Grant Permission</button>
            </form>
          </div>

          <div className="administration-records realm-permission-records">
            <h3>Active Delegations</h3>
            {activeGrants.map((grant) => (
              <article key={grant.id}>
                <span>{grant.permission_code} · {grant.expires_at ? "EXPIRING" : "NO EXPIRY"}</span>
                <h4>{profileById.get(grant.member_id) ?? "Active Member"}</h4>
                {grant.reason ? <p>{grant.reason}</p> : null}
                {grant.expires_at ? <p>Expires {new Date(grant.expires_at).toLocaleString()}</p> : null}
                <form action={setMemberPermissionAction} className="permission-revoke-form">
                  <input type="hidden" name="memberId" value={grant.member_id} />
                  <input type="hidden" name="permissionCode" value={grant.permission_code} />
                  <input type="hidden" name="granted" value="false" />
                  <input type="hidden" name="reason" value="Revoked by Emperor" />
                  <button type="submit">Revoke Permission</button>
                </form>
              </article>
            ))}
            {!activeGrants.length ? <p>No administrative permissions have been delegated.</p> : null}
          </div>
        </>
      ) : (
        <p className="administration-restricted-note">Permission delegation and rank challenge configuration are reserved to the Emperor.</p>
      )}
    </section>
  );
}
