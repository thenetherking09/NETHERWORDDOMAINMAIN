import Link from "next/link";

export default function HomePage() {
  return (
    <main className="entrance-page">
      <header className="entrance-header">
        <span className="crest-mark" aria-hidden="true">N</span>
        <span className="wordmark">NETHERWORLD CASTLE</span>
        <span className="header-rule" aria-hidden="true" />
        <span className="header-caption">THE IMPERIAL DOMAIN</span>
      </header>

      <section className="gate-scene" aria-labelledby="entrance-title">
        <div className="gate-silhouette" aria-hidden="true">
          <div className="gate-tower gate-tower-left" />
          <div className="gate-tower gate-tower-right" />
          <div className="gate-arch">
            <div className="gate-inner">
              <div className="gate-door gate-door-left" />
              <div className="gate-door gate-door-right" />
              <div className="gate-seal">N</div>
            </div>
          </div>
          <span className="gate-flame gate-flame-left" />
          <span className="gate-flame gate-flame-right" />
        </div>

        <div className="entrance-copy">
          <p className="eyebrow">THE OUTER GATE · THE ONLY THRESHOLD</p>
          <h1 id="entrance-title">Netherworld<br /><em>Castle.</em></h1>
          <p className="entrance-description">
            Beyond these ancient doors lies the imperial domain: its halls,
            galleries, private chambers and the records of its residents.
          </p>
          <Link className="gate-action" href="/realm">
            <span>Approach the Signet Portal</span>
            <span className="action-arrow" aria-hidden="true">↗</span>
          </Link>
          <p className="entrance-footnote">IDENTITY IS REQUIRED · ACCESS IS VERIFIED AT EVERY DOOR</p>
        </div>
      </section>

      <footer className="entrance-footer">
        <span>ONE CASTLE · ONE DOMAIN</span>
        <span className="footer-divider" aria-hidden="true" />
        <span>THE SIGNET KEEPS THE GATE</span>
      </footer>
    </main>
  );
}
