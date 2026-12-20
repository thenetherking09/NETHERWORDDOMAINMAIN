import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { hasSupabasePublicConfig } from "@/lib/supabase/env";
import { signOutAction } from "./actions";
import { TelegramSignIn } from "@/components/auth/TelegramSignIn";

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
  "telegram-welcome": "Telegram has verified your Signet. The threshold is open.",
};

const errors: Record<string, string> = {
  "portal-not-configured": "The Signet Portal is awaiting its secure Supabase connection.",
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
          Present your Telegram identity to establish your Signet within the domain.
        </p>

        {message ? <p className="auth-message" role="status">{message}</p> : null}
        {error ? <p className="auth-error" role="alert">{error}</p> : null}

        <section className="auth-card telegram-auth-card" aria-labelledby="telegram-signin-title">
          <span className="panel-status">SECURE IDENTITY · TELEGRAM</span>
          <h2 id="telegram-signin-title">Enter the Domain</h2>
          <p className="auth-note">
            Present your verified Telegram identity. New visitors are admitted
            automatically as Commoners and receive their own private chamber.
          </p>
          <TelegramSignIn botUsername={(process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME ?? "").replace(/^@/, "")} />
          <p className="auth-note">
            Your Telegram identity is verified by the castle server. Your
            Telegram account is linked to one permanent Signet.
          </p>
        </section>

        <Link className="text-link" href="/">Return to the outer gate</Link>
      </div>
    </main>
  );
}
