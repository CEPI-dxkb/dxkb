import Image from "next/image";

import { Card, CardContent } from "@/components/ui/card";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
} from "@/components/ui/carousel";
import {
  dxkbPublications,
  publicationsPerRow,
  type Publication,
} from "@/lib/publications";

interface HomePublicationsProps {
  /** Defaults to the curated list; tests pass their own. */
  items?: readonly Publication[];
}

const imageSizes = "(min-width: 1024px) 25vw, (min-width: 768px) 50vw, 100vw";

const PublicationCard = ({ item }: { item: Publication }) => (
  <Card className="h-96 w-full overflow-hidden p-0">
    <CardContent className="flex size-full flex-col p-0">
      <div className="relative h-1/2 w-full shrink-0">
        <Image
          src={item.image}
          alt=""
          fill
          sizes={imageSizes}
          className="object-cover"
        />
      </div>
      <div className="flex min-h-0 flex-col gap-2 p-4">
        <h3 className="line-clamp-3 font-bold">
          <a
            href={item.url}
            target="_blank"
            rel="noopener noreferrer"
            className="news-link"
          >
            {item.title}
          </a>
        </h3>
        <p className="line-clamp-4 text-sm text-muted-foreground">
          {item.description}
        </p>
      </div>
    </CardContent>
  </Card>
);

/**
 * The home page's "DXKB Publications": papers and presentations by the DXKB
 * team, each card linking to the paper. Up to `publicationsPerRow` sit in one
 * centered row; more scroll as a carousel. Renders nothing when the list is
 * empty.
 */
const HomePublications = ({ items = dxkbPublications }: HomePublicationsProps) => {
  if (items.length === 0) return null;

  return (
    <section
      aria-labelledby="home-publications-heading"
      className="mx-auto my-16 w-full max-w-7xl"
    >
      <h2
        id="home-publications-heading"
        className="mb-6 text-center text-2xl font-bold"
      >
        DXKB Publications
      </h2>

      {items.length > publicationsPerRow ? (
        <Carousel opts={{ align: "start", loop: false }} className="mx-16">
          <CarouselContent>
            {items.map((item) => (
              <CarouselItem
                key={item.url}
                className="md:basis-1/2 lg:basis-1/4"
              >
                <div className="p-1">
                  <PublicationCard item={item} />
                </div>
              </CarouselItem>
            ))}
          </CarouselContent>
          <CarouselPrevious />
          <CarouselNext />
        </Carousel>
      ) : (
        // The same item padding as the carousel's, so both layouts space cards alike.
        <div className="mx-16">
          <ul className="-ml-4 flex flex-wrap justify-center">
            {items.map((item) => (
              <li
                key={item.url}
                className="basis-full pl-4 md:basis-1/2 lg:basis-1/4"
              >
                <div className="p-1">
                  <PublicationCard item={item} />
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
};

export default HomePublications;
