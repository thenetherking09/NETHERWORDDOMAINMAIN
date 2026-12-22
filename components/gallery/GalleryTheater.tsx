"use client";

import Image from "next/image";
import { useEffect, useState } from "react";

export type GalleryTheaterItem = {
  id: string;
  title: string;
  description: string | null;
  src: string | null;
  mediaType: "IMAGE" | "VIDEO";
  statusMessage?: string;
};

export function GalleryTheater({ items }: { items: GalleryTheaterItem[] }) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const activeItem = activeIndex === null ? null : items[activeIndex];

  function close() {
    setActiveIndex(null);
  }

  function move(step: number) {
    if (activeIndex === null || !items.length) return;
    setActiveIndex((activeIndex + step + items.length) % items.length);
  }

  useEffect(() => {
    if (activeIndex === null) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setActiveIndex(null);
      if (event.key === "ArrowLeft") {
        setActiveIndex((current) => current === null ? null : (current - 1 + items.length) % items.length);
      }
      if (event.key === "ArrowRight") {
        setActiveIndex((current) => current === null ? null : (current + 1) % items.length);
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [activeIndex, items.length]);

  return (
    <>
      <div className="gallery-item-grid">
        {items.map((item, index) => (
          <article className="gallery-item-card" key={item.id}>
            <button
              type="button"
              className="gallery-theater-trigger"
              disabled={!item.src}
              onClick={() => setActiveIndex(index)}
              aria-label={item.src ? `Open exhibit ${index + 1}: ${item.title}` : `Exhibit unavailable: ${item.title}`}
            >
              <div className="gallery-item-art">
                {item.src ? (
                  item.mediaType === "VIDEO" ? (
                    <div className="gallery-video-poster">
                      <video src={item.src} muted playsInline preload="metadata" aria-hidden="true" />
                      <span className="gallery-video-play" aria-hidden="true">▶</span>
                    </div>
                  ) : (
                    <Image
                      className="gallery-asset-media"
                      src={item.src}
                      alt=""
                      fill
                      sizes="(max-width: 680px) 100vw, (max-width: 1100px) 50vw, 33vw"
                      unoptimized
                    />
                  )
                ) : (
                  <div className="gallery-item-placeholder" role="img" aria-label="Media preview unavailable">
                    <span>EXHIBIT UNAVAILABLE</span>
                    <small>{item.statusMessage ?? "This exhibit is not ready to preview."}</small>
                  </div>
                )}
              </div>
              <div className="gallery-item-copy">
                <span className="gallery-item-number">EXHIBIT {String(index + 1).padStart(2, "0")}</span>
                <h3>{item.title}</h3>
                {item.description ? <p>{item.description}</p> : null}
              </div>
            </button>
          </article>
        ))}
      </div>

      {activeItem?.src ? (
        <div className="gallery-theater-overlay">
          <section className="gallery-theater-dialog" role="dialog" aria-modal="true" aria-label={activeItem.title}>
            <header className="gallery-theater-header">
              <div>
                <span>EXHIBIT {String(activeIndex! + 1).padStart(2, "0")} / {String(items.length).padStart(2, "0")}</span>
                <h2>{activeItem.title}</h2>
              </div>
              <button type="button" className="gallery-theater-close" onClick={close} aria-label="Close exhibit">×</button>
            </header>
            <div className="gallery-theater-stage">
              <button type="button" className="gallery-theater-nav" onClick={() => move(-1)} aria-label="Previous exhibit">‹</button>
              <div className="gallery-theater-media">
                {activeItem.mediaType === "VIDEO" ? (
                  <video key={activeItem.id} src={activeItem.src} controls playsInline preload="metadata" />
                ) : (
                  <Image
                    key={activeItem.id}
                    src={activeItem.src}
                    alt={activeItem.title}
                    fill
                    sizes="90vw"
                    unoptimized
                  />
                )}
              </div>
              <button type="button" className="gallery-theater-nav" onClick={() => move(1)} aria-label="Next exhibit">›</button>
            </div>
            {activeItem.description ? <p className="gallery-theater-description">{activeItem.description}</p> : null}
            <footer className="gallery-theater-footer">
              <span>THE GALLERY WING · PRESERVED EXHIBITION</span>
              <span>USE ← → TO NAVIGATE · ESC TO CLOSE</span>
            </footer>
          </section>
        </div>
      ) : null}
    </>
  );
}
