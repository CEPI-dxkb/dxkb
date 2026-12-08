import Link from "next/link";

import { Card, CardContent } from "@/components/ui/card";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
} from "@/components/ui/carousel";
import { formatCepiNewsDate, type CepiNewsItem } from "@/lib/cepi-news";

import { NewsCardImage } from "./news-card-image";

interface NewsCarouselProps {
  items: CepiNewsItem[];
}

/** The home page's latest CEPI news; `HomeNews` hides it when there is none. */
const NewsCarousel = ({ items }: NewsCarouselProps) => {
  return (
    <section
      id="news-carousel-container"
      aria-labelledby="news-carousel-heading"
      className="mx-auto my-16 max-w-7xl items-center"
    >
      <div className="mb-6 flex flex-col items-center gap-1">
        <h3 id="news-carousel-heading" className="text-2xl font-bold">
          News
        </h3>
        <Link href="/news" className="news-link text-sm">
          View all news
        </Link>
      </div>

      <Carousel opts={{ align: "start", loop: false }} className="mx-16">
        <CarouselContent>
          {items.map((item, index) => (
            <CarouselItem key={item.url} className="md:basis-1/2 lg:basis-1/4">
              <div className="p-1">
                <Card className="h-96 w-full overflow-hidden p-0">
                  <CardContent className="flex size-full flex-col p-0">
                    <div className="relative h-1/2 w-full shrink-0">
                      <NewsCardImage
                        src={item.image}
                        alt=""
                        sizes="(min-width: 1024px) 25vw, (min-width: 768px) 50vw, 100vw"
                        priority={index === 0}
                      />
                    </div>
                    <div className="flex min-h-0 flex-col gap-2 p-4">
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="news-link"
                      >
                        <h4 className="line-clamp-3 font-bold">{item.title}</h4>
                      </a>
                      {item.date ? (
                        <time
                          dateTime={item.date}
                          className="text-sm text-foreground"
                        >
                          {formatCepiNewsDate(item.date)}
                        </time>
                      ) : null}
                      <p className="line-clamp-3 text-sm text-muted-foreground">
                        {item.description}
                      </p>
                    </div>
                  </CardContent>
                </Card>
              </div>
            </CarouselItem>
          ))}
        </CarouselContent>
        <CarouselPrevious />
        <CarouselNext />
      </Carousel>
    </section>
  );
};

export default NewsCarousel;
