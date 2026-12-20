"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type MouseEvent, type ReactNode } from "react";

export function DoorwayLink({
  href,
  children,
  transitionMode,
  reducedMotion,
  className = "doorway-link",
}: {
  href: string;
  children: ReactNode;
  transitionMode: "CINEMATIC" | "INSTANT" | "BOTH";
  reducedMotion: boolean;
  className?: string;
}) {
  const router = useRouter();
  const [transitioning, setTransitioning] = useState(false);
  const cinematicEnabled = transitionMode !== "INSTANT" && !reducedMotion;

  function handleClick(event: MouseEvent<HTMLAnchorElement>) {
    if (
      !cinematicEnabled ||
      transitioning ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }

    event.preventDefault();
    setTransitioning(true);
    window.setTimeout(() => router.push(href), 420);
  }

  return (
    <>
      <Link href={href} className={className} onClick={handleClick}>
        {children}
      </Link>
      {transitioning ? (
        <div className="door-transition-screen" role="status" aria-live="polite">
          <span className="door-transition-seal">N</span>
          <span>Passing through the doorway</span>
        </div>
      ) : null}
    </>
  );
}
