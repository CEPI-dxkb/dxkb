"use client";

import type { ReactNode } from "react";

import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
} from "@/components/ui/carousel";

export interface PublicationSlide {
  key: string;
  content: ReactNode;
}

/**
 * Loaded only when `HomePublications` has more than `publicationsPerRow` items,
 * keeping `embla-carousel-react` out of the home page bundle otherwise.
 */
export function HomePublicationsCarousel({
  slides,
}: {
  slides: readonly PublicationSlide[];
}) {
  return (
    <Carousel opts={{ align: "start", loop: false }} className="mx-16">
      <CarouselContent>
        {slides.map((slide) => (
          <CarouselItem key={slide.key} className="md:basis-1/2 lg:basis-1/4">
            <div className="p-1">{slide.content}</div>
          </CarouselItem>
        ))}
      </CarouselContent>
      <CarouselPrevious />
      <CarouselNext />
    </Carousel>
  );
}
