import type { SupabaseClient } from "@supabase/supabase-js";
import { updatePasswordAction } from "@/app/castle/security/actions";

export async function SecurityChamberPanel({
  supabase,
  message,
  error,
}: {
  supabase: SupabaseClient;
  message?: string;
  error?: string;
}) {
  const { data } = await supabase.auth.getUser();
  const email = data.user?.email ?? "Email unavailable";

  return (
    <section className="security-panel" aria-labelledby="security-title">
      <div className="castle-section-heading">
        <div>
          <p className="eyebrow">BASEMENT · PRIVATE ACCOUNT SECURITY</p>
          <h2 id="security-title">Security Chamber</h2>
        </div>
        <span className="directory-count">SIGNET PROTECTED</span>
      </div>

      <div className="security-account-card">
        <span>AUTHENTICATED ACCOUNT</span>
        <strong>{email}</strong>
        <p>Account access and password credentials are managed by Supabase Auth. The castle never stores your raw password.</p>
      </div>

      {message === "password-updated" ? <p className="auth-message" role="status">Your password has been updated.</p> : null}
      {error === "invalid-password" ? <p className="auth-error" role="alert">Use a password of at least 12 characters and enter it identically in both fields.</p> : null}
      {error === "password-update-failed" ? <p className="auth-error" role="alert">The password could not be changed. Your session may need to be refreshed or re-authenticated.</p> : null}

      <form action={updatePasswordAction} className="security-password-form">
        <div>
          <p className="eyebrow">CREDENTIALS</p>
          <h3>Change Password</h3>
          <p>Choose a unique password that you do not use on another service.</p>
        </div>
        <label>
          <span>New password</span>
          <input type="password" name="password" minLength={12} maxLength={128} autoComplete="new-password" required />
        </label>
        <label>
          <span>Confirm new password</span>
          <input type="password" name="confirmation" minLength={12} maxLength={128} autoComplete="new-password" required />
        </label>
        <button type="submit" className="auth-button">Update Password</button>
      </form>

      <div className="security-guidance">
        <h3>Account Protection</h3>
        <ul>
          <li>Never share your password or bootstrap secret with another member.</li>
          <li>A public signet inscription never grants rank, title, chamber access or authority.</li>
          <li>Administrative powers are checked on the server for each protected operation.</li>
          <li>Use Release Signet in the castle header when leaving a shared device.</li>
        </ul>
      </div>
    </section>
  );
}
