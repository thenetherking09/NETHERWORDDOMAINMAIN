import Link from "next/link";

export default function HomePage() {
  return (
    <main className="entrance-page">
      <div className="weather-layer" aria-hidden="true" />
      <div className="moon-haze" aria-hidden="true" />
      <header className="entrance-header">
        <span className="crest-mark" aria-hidden="true">N</span>
        <span className="wordmark">NETHERWORLD DOMAIN</span>
        <span className="header-rule" />
        <span className="header-caption">THE IMPERIAL REALM</span>
      </header>

      <section className="gate-scene" aria-labelledby="entrance-title">
        <div className="gate-silhouette" aria-hidden="true">
          <div className="gate-tower gate-tower-left" />
          <div className="gate-tower gate-tower-right" />
          <div className="gate-arch">
            <div className="gate-inner">
              <div className="gate-door gate-door-left" />
              <div className="gate-door gate-door-right" />
              <div className="gate-seal" aria-hidden="true">N</div>
            </div>
          </div>
          <div className="gate-flame gate-flame-left" />
          <div className="gate-flame gate-flame-right" />
        </div>

        <div className="entrance-copy">
          <p className="eyebrow">BEYOND THE VEIL OF THE KNOWN WORLD</p>
          <h1 id="entrance-title">The Castle<br /><em>Awaits.</em></h1>
          <p className="entrance-description">
            An ancient domain. A sovereign order. A world contained within
            walls that have endured the passing of empires.
          </p>
          <Link className="gate-action" href="/realm">
            <span>Approach the Gate</span>
            <span className="action-arrow" aria-hidden="true">↗</span>
          </Link>
          <p className="entrance-footnote">THE REALM IS ONE. THE GATE IS THE THRESHOLD.</p>
        </div>
      </section>

      <footer className="entrance-footer">
        <span>EST. BEYOND RECORDED TIME</span>
        <span className="footer-divider" />
        <span>THE NETHERWORLD CASTLE</span>
        <span className="footer-divider" />
        <span>ALL PATHS LEAD WITHIN</span>
      </footer>
    </main>
  );
}
