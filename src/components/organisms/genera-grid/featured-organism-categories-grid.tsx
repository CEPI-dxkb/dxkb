import type { FeaturedOrganismCategory } from "./featured-all-organisms-data";
import { FeaturedCardGrid, FeaturedSection } from "./featured-organisms-grid";

interface FeaturedOrganismCategoriesGridProps {
  categories: FeaturedOrganismCategory[];
  title: string;
  subtitle: string;
}

export function FeaturedOrganismCategoriesGrid({
  categories,
  title,
  subtitle,
}: FeaturedOrganismCategoriesGridProps) {
  return (
    <FeaturedSection title={title} subtitle={subtitle}>
      <div className="flex flex-col gap-flow">
        {categories.map((cat) => (
          <div key={cat.title} className="flex flex-col gap-2">
            <h3 className="text-xs font-semibold tracking-widest text-muted-foreground uppercase">
              {cat.title}
            </h3>
            <FeaturedCardGrid organisms={cat.organisms} />
          </div>
        ))}
      </div>
    </FeaturedSection>
  );
}
