import Link from "next/link";

export default function HomePage() {
  return (
    <main className="threshold-page">
      <div className="threshold-vault" aria-hidden="true"><div className="vault-rune">N</div></div>
      <div className="threshold-content">
        <p className="eyebrow">NETHERWORLD DOMAIN</p>
        <h1>Your space.<br /><em>Your connections.</em></h1>
        <p className="threshold-intro">
          A private home for your galleries, contacts, Oracle stories, and connected Telegram services.
        </p>
        <Link className="gate-action" href="/realm">
          <span>Sign in or create an account</span><span className="action-arrow" aria-hidden="true">↗</span>
        </Link>
      </div>
    </main>
  );
}
