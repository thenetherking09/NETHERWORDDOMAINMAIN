import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { hasSupabasePublicConfig } from "@/lib/supabase/env";
import { signInAction, signOutAction, signUpAction } from "./actions";

export const metadata = {
  title: "The Signet Threshold",
};

type RealmPageProps = {
  searchParams: Promise<{
    message?: string;
    error?: string;
  }>;
};

const messages: Record<string, string> = {
  welcome: "Your Signet has been recognized. The threshold is open.",
  "confirm-email": "A confirmation message has been sent. Confirm your email before entering.",
  "account-created": "Your account has been created. Your Commoner profile and personal chamber are provisioned.",
  "signed-out": "Your Signet has been released from this session.",
};

const errors: Record<string, string> = {
  "portal-not-configured": "The Signet Portal is awaiting its secure Supabase connection.",
  "missing-fields": "Enter both your email address and password.",
  "sign-in-failed": "The supplied credentials could not be verified.",
  "invalid-registration": "Enter a display name, a valid email, and a password of at least 12 characters.",
  "registration-failed": "The account could not be created. Check the details or try again later.",
  "confirmation-failed": "The email confirmation link could not be verified. Request a new confirmation email and try again.",
};

export default async function RealmThresholdPage({ searchParams }: RealmPageProps) {
  const params = await searchParams;
  const message = params.message ? messages[params.message] : undefined;
  const error = params.error ? errors[params.error] : undefined;

  if (!hasSupabasePublicConfig()) {
    return (
      <main className="threshold-page">
        <div className="threshold-vault" aria-hidden="true">
          <div className="vault-rune">N</div>
        </div>
        <div className="threshold-content">
          <p className="eyebrow">NETHERWORLD DOMAIN · REALM ENTRY</p>
          <h1>The Signet<br /><em>Threshold</em></h1>
          <p className="threshold-intro">
            The Gate has been approached. The Signet Portal is ready for its
            secure identity connection.
          </p>
          <div className="threshold-panel">
            <span className="panel-seal" aria-hidden="true">✦</span>
            <h2>Portal connection required</h2>
            <p>
              Configure the Supabase project URL and publishable key in the
              deployment environment to activate registration and sign-in.
              This preview does not authenticate members or grant access.
            </p>
            <span className="panel-status">SIGNET PORTAL · AWAITING CONNECTION</span>
          </div>
          <Link className="text-link" href="/">Return to the outer gate</Link>
        </div>
      </main>
    );
  }

  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const claims = claimsData?.claims;

  if (claims?.sub) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("display_name, signet, account_status")
      .eq("id", claims.sub)
      .maybeSingle();

    const accountActive = profile?.account_status === "ACTIVE";

    return (
      <main className="threshold-page">
        <div className="threshold-vault" aria-hidden="true">
          <div className="vault-rune">N</div>
        </div>
        <div className="threshold-content">
          <p className="eyebrow">NETHERWORLD DOMAIN · SIGNET VERIFIED</p>
          <h1>{accountActive ? <>Welcome<br /><em>Within.</em></> : <>Access<br /><em>Restricted.</em></>}</h1>
          <div className="threshold-panel threshold-member-card">
            <span className="panel-seal" aria-hidden="true">✦</span>
            <h2>{profile?.display_name ?? "Identity Verified"}</h2>
            <p className="member-signet">
              {profile?.signet ?? "Personal Signet not yet inscribed"}
            </p>
            <p>
              {!profile
                ? "Your identity is verified, but the member registry record is unavailable. The database installation or account-provisioning trigger may still be pending."
                : accountActive
                  ? "Your identity session is verified. Room entry and administrative authority are evaluated separately by the castle access system."
                  : "This account is suspended or restricted. Castle data and room access remain unavailable. Contact an authorized administrator."}
            </p>
            <span className="panel-status">{accountActive ? "IDENTITY VERIFIED · AUTHORITY NOT IMPLIED" : "ACCOUNT ACCESS RESTRICTED"}</span>
            {accountActive ? (
              <Link className="gate-action realm-enter-action" href="/castle">
                <span>Enter the Grand Hall</span>
                <span className="action-arrow" aria-hidden="true">↗</span>
              </Link>
            ) : null}
            <form action={signOutAction}>
              <button className="auth-button auth-button-secondary" type="submit">
                Release Signet
              </button>
            </form>
          </div>
          {message ? <p className="auth-message">{message}</p> : null}
          <Link className="text-link" href="/">Return to the outer gate</Link>
        </div>
      </main>
    );
  }

  return (
    <main className="threshold-page threshold-auth-page">
      <div className="threshold-vault" aria-hidden="true">
        <div className="vault-rune">N</div>
      </div>
      <div className="threshold-content threshold-auth-content">
        <p className="eyebrow">NETHERWORLD DOMAIN · SIGNET PORTAL</p>
        <h1>Bind Your<br /><em>Signet.</em></h1>
        <p className="threshold-intro">
          Present your credentials to establish your identity within the domain.
        </p>

        {message ? <p className="auth-message" role="status">{message}</p> : null}
        {error ? <p className="auth-error" role="alert">{error}</p> : null}

        <div className="threshold-auth-grid">
          <section className="auth-card" aria-labelledby="sign-in-title">
            <span className="panel-status">RETURNING MEMBER</span>
            <h2 id="sign-in-title">Enter the Domain</h2>
            <form action={signInAction} className="auth-form">
              <label className="auth-label">
                Email address
                <input className="auth-input" name="email" type="email" autoComplete="email" required />
              </label>
              <label className="auth-label">
                Password
                <input className="auth-input" name="password" type="password" autoComplete="current-password" required />
              </label>
              <button className="auth-button" type="submit">Bind Existing Signet</button>
            </form>
          </section>

          <section className="auth-card" aria-labelledby="create-account-title">
            <span className="panel-status">NEW TO THE CASTLE</span>
            <h2 id="create-account-title">Create Your Signet</h2>
            <form action={signUpAction} className="auth-form">
              <label className="auth-label">
                Display name
                <input className="auth-input" name="displayName" type="text" autoComplete="nickname" maxLength={60} required />
              </label>
              <label className="auth-label">
                Email address
                <input className="auth-input" name="email" type="email" autoComplete="email" required />
              </label>
              <label className="auth-label">
                Password
                <input className="auth-input" name="password" type="password" autoComplete="new-password" minLength={12} required />
              </label>
              <button className="auth-button" type="submit">Establish Identity</button>
            </form>
            <p className="auth-note">
              New accounts begin as Commoner. Titles, permissions and authority
              are assigned separately; registration never creates an Emperor.
            </p>
          </section>
        </div>

        <Link className="text-link" href="/">Return to the outer gate</Link>
      </div>
    </main>
  );
}
