"use client";

import Link from "next/link";
import type { CSSProperties } from "react";

const RUNES = ["∆", "‡", "Ω", "⚚", "⊗", "ψ"];

const PORTALS = [
  {
    href: "/gallery",
    title: "GALLERY WING",
    subtitle: "Ten permanent corridors of preserved collections.",
    image: "/bg/gallery-bg.webp",
    symbol: "∆‡Ω⚚⊗",
  },
  {
    href: "/oracle",
    title: "THE ORACLE",
    subtitle: "A quiet chamber for reflection and preserved entries.",
    image: "/bg/oracle-bg.webp",
    symbol: "⊗Ω‡∆",
  },
  {
    href: "/castle/locations/FIRST_COMMUNITY_HALL",
    title: "COMMUNITY HALL",
    subtitle: "The gathering place for the castle's residents.",
    image: "/bg/index-bg.webp",
    symbol: "⚚⊗‡Ω",
  },
  {
    href: "/contacts",
    title: "ENVOY WALKWAY",
    subtitle: "Your member connections and private correspondence.",
    image: "/bg/contact-bg.webp",
    symbol: "∆‡Ω⚚",
  },
] as const;

function decrypt(target: HTMLElement) {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const finalText = target.dataset.text ?? target.textContent ?? "";
  let iteration = 0;
  const timer = window.setInterval(() => {
    target.textContent = finalText
      .split("")
      .map((character, index) => {
        if (character === " ") return " ";
        return index < iteration ? finalText[index] : RUNES[Math.floor(Math.random() * RUNES.length)];
      })
      .join("");
    iteration += 0.45;
    if (iteration >= finalText.length) {
      target.textContent = finalText;
      window.clearInterval(timer);
    }
  }, 28);
}

export function OGPortalGrid({ displayName }: { displayName: string }) {
  return (
    <section className="og-dashboard" aria-label="Castle portal directory">
      <aside className="og-dashboard-side og-dashboard-side-left">
        <p className="og-lore">
          THE CASTLE ENDURES.<br /><br />
          EVERY DOOR HAS A PURPOSE.<br /><br />
          EVERY CHAMBER HAS A KEEPER.<br /><br />
          THE REALM REMEMBERS.
        </p>
      </aside>

      <div className="og-dashboard-center">
        <header className="og-nexus-header">
          <p className="og-time-greeting">THE ARCHIVES AWAIT YOUR RETURN.</p>
          <p className="og-title-kicker">NETHERWORLD CASTLE</p>
          <h1 className="og-main-title" data-text="THE IMPERIAL DOMAIN" onMouseEnter={(event) => decrypt(event.currentTarget)}>
            ∆‡Ω⚚⊗ ‡⚚Ω∆
          </h1>
          <p className="og-signet-display">THE SIGNET RECOGNIZES: {displayName.toUpperCase()}</p>
          <p className="og-intro-copy">Choose a passage and continue through the halls of the castle.</p>
        </header>

        <nav className="og-portal-grid" aria-label="Principal castle destinations">
          {PORTALS.map((portal) => (
            <Link
              className="og-portal-card"
              href={portal.href}
              key={portal.href}
              style={{ "--portal-image": `url("${portal.image}")` } as CSSProperties}
              onMouseEnter={(event) => {
                const label = event.currentTarget.querySelector<HTMLElement>(".og-portal-label");
                if (label) decrypt(label);
              }}
              onFocus={(event) => {
                const label = event.currentTarget.querySelector<HTMLElement>(".og-portal-label");
                if (label) decrypt(label);
              }}
            >
              <span className="og-portal-symbol" aria-hidden="true">{portal.symbol}</span>
              <span className="og-portal-label" data-text={portal.title}>{portal.title}</span>
              <span className="og-portal-subtitle">{portal.subtitle}</span>
              <span className="og-portal-enter">ENTER PASSAGE ↗</span>
            </Link>
          ))}
        </nav>
      </div>

      <aside className="og-dashboard-side og-dashboard-side-right">
        <p className="og-whispers">
          THE GALLERY PRESERVES.<br /><br />
          THE ORACLE REFLECTS.<br /><br />
          THE HALL CONNECTS.<br /><br />
          YOUR SIGNET IS YOURS.
        </p>
      </aside>
    </section>
  );
}
