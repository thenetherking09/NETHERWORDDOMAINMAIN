"use client";

import Image from "next/image";
import { useState } from "react";

export function GalleryAssetPreview({
  src,
  alt,
  mediaType,
}: {
  src: string;
  alt: string;
  mediaType: "IMAGE" | "VIDEO";
}) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div className="gallery-item-placeholder" role="img" aria-label={`${alt}: preview unavailable`}>
        <span>PREVIEW UNAVAILABLE</span>
        <small>The media file could not be loaded. Check its Storage path and access policy.</small>
      </div>
    );
  }

  if (mediaType === "VIDEO") {
    return (
      <video
        className="gallery-asset-media"
        src={src}
        controls
        playsInline
        preload="metadata"
        aria-label={alt}
        onError={() => setFailed(true)}
      />
    );
  }

  return (
    <Image
      className="gallery-asset-media"
      src={src}
      alt={alt}
      fill
      sizes="(max-width: 680px) 100vw, (max-width: 1100px) 50vw, 33vw"
      unoptimized
      onError={() => setFailed(true)}
    />
  );
}
