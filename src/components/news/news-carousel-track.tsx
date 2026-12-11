"use client";

import * as React from "react";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface NewsCarouselTrackProps {
  className?: string;
  children: React.ReactNode;
}

const scrollEdgeEpsilonPx = 1;

/**
 * Lightweight native scroll-snap carousel track replacing `embla-carousel-react`
 * for the home page news strip.
 */
export function NewsCarouselTrack({
  className,
  children,
}: NewsCarouselTrackProps) {
  const trackRef = React.useRef<HTMLDivElement>(null);
  const [canScrollPrev, setCanScrollPrev] = React.useState(false);
  const [canScrollNext, setCanScrollNext] = React.useState(false);

  const scrollByStep = (direction: -1 | 1) => {
    const track = trackRef.current;
    if (!track) return;
    const firstSlide = track.firstElementChild;
    const slideWidth =
      firstSlide instanceof HTMLElement
        ? firstSlide.getBoundingClientRect().width
        : 0;
    const step = slideWidth > 0 ? slideWidth : track.clientWidth;
    if (step <= 0) return;
    if (typeof track.scrollBy === "function") {
      track.scrollBy({ left: direction * step, behavior: "smooth" });
    } else {
      track.scrollLeft += direction * step;
    }
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      scrollByStep(-1);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      scrollByStep(1);
    }
  };

  React.useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    let cancelled = false;

    const update = () => {
      if (cancelled) return;
      const maxScroll = track.scrollWidth - track.clientWidth;
      setCanScrollPrev(track.scrollLeft > scrollEdgeEpsilonPx);
      setCanScrollNext(
        maxScroll > scrollEdgeEpsilonPx &&
          track.scrollLeft < maxScroll - scrollEdgeEpsilonPx,
      );
    };

    queueMicrotask(update);
    track.addEventListener("scroll", update, { passive: true });
    const observer =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(update);
    observer?.observe(track);

    return () => {
      cancelled = true;
      track.removeEventListener("scroll", update);
      observer?.disconnect();
    };
  }, []);

  return (
    <div
      onKeyDownCapture={handleKeyDown}
      className={cn("relative", className)}
      role="region"
      aria-roledescription="carousel"
      data-slot="carousel"
    >
      <div
        ref={trackRef}
        data-slot="carousel-content"
        className="-ml-4 no-scrollbar flex snap-x snap-mandatory overflow-x-auto scroll-smooth"
      >
        {children}
      </div>
      <Button
        type="button"
        data-slot="carousel-previous"
        variant="outline"
        size="icon-sm"
        className="absolute top-1/2 -left-12 -translate-y-1/2 touch-manipulation"
        disabled={!canScrollPrev}
        onClick={() => {
          scrollByStep(-1);
        }}
      >
        <ChevronLeftIcon />
        <span className="sr-only">Previous slide</span>
      </Button>
      <Button
        type="button"
        data-slot="carousel-next"
        variant="outline"
        size="icon-sm"
        className="absolute top-1/2 -right-12 -translate-y-1/2 touch-manipulation"
        disabled={!canScrollNext}
        onClick={() => {
          scrollByStep(1);
        }}
      >
        <ChevronRightIcon />
        <span className="sr-only">Next slide</span>
      </Button>
    </div>
  );
}
