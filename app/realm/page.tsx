import Link from "next/link";

export const metadata = {
  title: "The Signet Threshold",
};

export default function RealmThresholdPage() {
  return (
    <main className="threshold-page">
      <div className="threshold-vault" aria-hidden="true">
        <div className="vault-rune">N</div>
      </div>
      <div className="threshold-content">
        <p className="eyebrow">NETHERWORLD DOMAIN · REALM ENTRY</p>
        <h1>The Signet<br /><em>Threshold</em></h1>
        <p className="threshold-intro">
          The Gate has been approached. The Signet Portal is being prepared
          for secure identity binding.
        </p>
        <div className="threshold-panel">
          <span className="panel-seal" aria-hidden="true">✦</span>
          <h2>Authentication is not yet active</h2>
          <p>
            This is the entrance preview only. No account is authenticated,
            no chamber is opened, and no realm permissions are granted here.
          </p>
          <span className="panel-status">PORTAL FOUNDATION · IN PROGRESS</span>
        </div>
        <Link className="text-link" href="/">Return to the outer gate</Link>
      </div>
    </main>
  );
}
