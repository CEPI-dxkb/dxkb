import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  advancedSearchTypes,
  advancedSearchSlug,
} from "@/constants/search-info";
import { AdvancedSearchForm } from "./advanced-search-form";
import { advancedSearchSpecs } from "./advanced-search-specs";

interface Props {
  params: Promise<{ type: string }>;
}

function typeForSlug(slug: string) {
  return advancedSearchTypes.find(
    (t) => advancedSearchSlug(t.typeTitle) === slug,
  );
}

/** "Genomes | Advanced Search | DXKB" (DXKBCORE-408). */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const type = typeForSlug((await params).type);
  return {
    title: type ? `${type.typeTitle} | Advanced Search` : "Advanced Search",
  };
}

export function generateStaticParams() {
  return advancedSearchTypes.map((t) => ({
    type: advancedSearchSlug(t.typeTitle),
  }));
}

export default async function AdvancedSearchPage({ params }: Props) {
  const { type: slug } = await params;
  const searchType = typeForSlug(slug);
  const spec = searchType && advancedSearchSpecs[searchType.id];
  if (!searchType || !spec) notFound();

  return (
    <section>
      <div className="mb-6">
        <h1 className="text-2xl font-bold">{searchType.typeTitle} Advanced Search</h1>
        <p className="text-sm text-muted-foreground">
          Use the fields below to build a precise search, then click Search to view results.
        </p>
      </div>
      <AdvancedSearchForm key={searchType.id} spec={spec} />
    </section>
  );
}
