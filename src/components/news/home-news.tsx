import { Skeleton } from "@/components/ui/skeleton";
import { cepiNewsLimit, getSharedCepiNews } from "@/lib/cepi-news";

import NewsCarousel from "./news-carousel";

/**
 * The home page's News section: the latest CEPI news, the same items `/news`
 * shows (one shared cache entry). Renders nothing when cepi.net fails or yields no
 * items (`getSharedCepiNews` never throws), rather than placeholder cards.
 */
const HomeNews = async () => {
  const items = await getSharedCepiNews(cepiNewsLimit);
  if (items.length === 0) return null;
  return <NewsCarousel items={items} />;
};

/** Holds the carousel's place while the news loads. */
export const HomeNewsSkeleton = () => (
  <section
    aria-busy="true"
    aria-label="Loading news"
    className="mx-auto my-16 w-full max-w-7xl"
  >
    <div className="mb-6 flex justify-center">
      <Skeleton className="h-8 w-24" />
    </div>
    <div className="mx-16 grid gap-4 md:grid-cols-2 lg:grid-cols-4">
      <Skeleton className="h-96" />
      <Skeleton className="hidden h-96 md:block" />
      <Skeleton className="hidden h-96 lg:block" />
      <Skeleton className="hidden h-96 lg:block" />
    </div>
  </section>
);

export default HomeNews;
