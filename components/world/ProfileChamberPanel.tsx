import type { SupabaseClient } from "@supabase/supabase-js";
import { updateProfileAction } from "@/app/castle/profile/actions";

export async function ProfileChamberPanel({
  supabase,
  memberId,
  titleDisplay,
  message,
  error,
}: {
  supabase: SupabaseClient;
  memberId: string;
  titleDisplay: string;
  message?: string;
  error?: string;
}) {
  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("display_name, signet, bio, visibility_state, joined_at")
    .eq("id", memberId)
    .maybeSingle();

  if (profileError || !profile) {
    return <section className="profile-panel"><p className="auth-error" role="alert">Your Chamber of Souls profile could not be loaded.</p></section>;
  }

  return (
    <section className="profile-panel" aria-labelledby="profile-title">
      <div className="castle-section-heading">
        <div>
          <p className="eyebrow">BASEMENT · CHAMBER OF SOULS</p>
          <h2 id="profile-title">Identity and Signet</h2>
        </div>
        <span className="directory-count">{titleDisplay}</span>
      </div>

      {message === "profile-saved" ? <p className="auth-message" role="status">Your identity record has been updated.</p> : null}
      {error === "invalid-profile" ? <p className="auth-error" role="alert">Check the display name, signet and biography lengths and profile visibility.</p> : null}
      {error === "profile-save-failed" ? <p className="auth-error" role="alert">Your profile could not be updated.</p> : null}

      <form action={updateProfileAction} className="profile-edit-form">
        <label>
          <span>Display name</span>
          <input name="displayName" defaultValue={profile.display_name} minLength={1} maxLength={60} required />
        </label>
        <label>
          <span>Personal signet inscription</span>
          <input name="signet" defaultValue={profile.signet ?? ""} maxLength={80} placeholder="An optional personal inscription" />
          <small>A displayed signet is decorative identity text. It never grants rank, title or authority.</small>
        </label>
        <label className="profile-bio-field">
          <span>Personal record</span>
          <textarea name="bio" defaultValue={profile.bio ?? ""} rows={4} maxLength={1200} placeholder="A short description for residents who can view your public profile." />
        </label>
        <label>
          <span>Profile visibility</span>
          <select name="visibilityState" defaultValue={profile.visibility_state}>
            <option value="PRIVATE">Private · only you and authorized administrators</option>
            <option value="PUBLIC">Public · visible in the Royal Registry</option>
          </select>
        </label>
        <div className="profile-record-meta">
          <span>MEMBER SINCE {new Date(profile.joined_at).toLocaleDateString()}</span>
          <span>RANK AND TITLE ARE CONTROLLED SEPARATELY</span>
        </div>
        <button className="auth-button" type="submit">Seal Identity Changes</button>
      </form>
    </section>
  );
}
