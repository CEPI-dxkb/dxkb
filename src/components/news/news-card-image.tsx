"use client";

import Image from "next/image";
import { useState } from "react";

// CEPI images sometimes 404, and an item can have none, so fall back to the logo.
const fallbackSrc = "/images/websites/cepi.png";

interface NewsCardImageProps {
  src: string;
  alt: string;
  /** The rendered width, for `next/image`'s `sizes`. */
  sizes?: string;
  priority?: boolean;
}

export const NewsCardImage = ({
  src,
  alt,
  sizes = "(min-width: 768px) 33vw, 100vw",
  priority = false,
}: NewsCardImageProps) => {
  const [hasError, setHasError] = useState(false);
  // Reset the error flag during render when `src` changes.
  const [prevSrc, setPrevSrc] = useState(src);
  if (src !== prevSrc) {
    setPrevSrc(src);
    setHasError(false);
  }

  const imageSrc = hasError || !src ? fallbackSrc : src;

  return (
    <Image
      src={imageSrc}
      alt={alt}
      fill
      sizes={sizes}
      priority={priority}
      className="object-cover"
      onError={() => {
        setHasError(true);
      }}
    />
  );
};
