import type { ReactNode } from "react";

import { GeneraCard } from "./genera-card";

export interface FeaturedOrganism {
  name: string;
  href: string;
  /** aria-label suffix; defaults to "overview" (taxonomy targets). Genome targets pass "genomes". */
  viewLabel?: string;
}

interface FeaturedSectionProps {
  title: string;
  subtitle: string;
  children: ReactNode;
}

export function FeaturedSection({ title, subtitle, children }: FeaturedSectionProps) {
  return (
    <section className="flex flex-col gap-flow">
      <div>
        <h2 className="text-2xl font-semibold tracking-normal">{title}</h2>
        <p className="text-base text-muted-foreground">{subtitle}</p>
      </div>
      {children}
    </section>
  );
}

export function FeaturedCardGrid({
  organisms,
}: {
  organisms: readonly FeaturedOrganism[];
}) {
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-2">
      {organisms.map((item) => (
        <GeneraCard
          key={item.name}
          name={item.name}
          href={item.href}
          viewLabel={item.viewLabel ?? "overview"}
        />
      ))}
    </div>
  );
}

interface FeaturedOrganismsGridProps {
  data: readonly FeaturedOrganism[];
  title: string;
  subtitle: string;
}

export function FeaturedOrganismsGrid({
  data,
  title,
  subtitle,
}: FeaturedOrganismsGridProps) {
  return (
    <FeaturedSection title={title} subtitle={subtitle}>
      <FeaturedCardGrid organisms={data} />
    </FeaturedSection>
  );
}
