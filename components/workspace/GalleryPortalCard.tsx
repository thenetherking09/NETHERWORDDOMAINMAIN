"use client";

import Link from "next/link";
import { useRef } from "react";

export function GalleryPortalCard({ previewSrc }: { previewSrc: string | null }) {
  const videoRef = useRef<HTMLVideoElement>(null);

  function playPreview() {
    if (!previewSrc || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const video = videoRef.current;
    if (!video) return;
    void video.play().catch(() => {
      // Browsers may decline playback; the still Gallery artwork remains visible.
    });
  }

  function stopPreview() {
    const video = videoRef.current;
    if (!video) return;
    video.pause();
    video.currentTime = 0;
  }

  return (
    <Link
      className="workspace-feature-card gallery-portal-card"
      href="/gallery"
      onMouseEnter={playPreview}
      onMouseLeave={stopPreview}
      onFocus={playPreview}
      onBlur={stopPreview}
    >
      {previewSrc ? (
        <video
          ref={videoRef}
          className="gallery-portal-video"
          src={previewSrc}
          muted
          loop
          playsInline
          preload="none"
          aria-hidden="true"
          tabIndex={-1}
        />
      ) : (
        <span className="gallery-portal-art" aria-hidden="true" />
      )}
      <span className="eyebrow">COLLECTIONS</span>
      <h2>Gallery</h2>
      <p>Enter the collections and browse the images and films preserved in each.</p>
      <span className="workspace-card-link">Open Gallery ↗</span>
      {previewSrc ? <span className="gallery-portal-hint">HOVER TO PREVIEW</span> : null}
    </Link>
  );
}
