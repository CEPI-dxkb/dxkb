import type { Metadata } from "next";
import type { ComponentType } from "react";
import { notFound } from "next/navigation";
import {
  advancedSearchTypes,
  advancedSearchSlug,
} from "@/constants/search-info";
import { GenomeSearch } from "./genome-search";
import { TaxaSearch } from "./taxa-search";
import { FeatureSearch } from "./feature-search";
import { StrainSearch } from "./strain-search";
import { DomainsSearch } from "./domains-search";
import { EpitopeSearch } from "./epitope-search";
import { ProteinStructureSearch } from "./protein-structure-search";
import { SurveillanceSearch } from "./surveillance-search";
import { SerologySearch } from "./serology-search";
import { ExperimentSearch } from "./experiment-search";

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

const searchForms: Record<string, ComponentType> = {
  genome: GenomeSearch,
  taxonomy: TaxaSearch,
  genome_feature: FeatureSearch,
  strain: StrainSearch,
  protein_feature: DomainsSearch,
  epitope: EpitopeSearch,
  protein_structure: ProteinStructureSearch,
  surveillance: SurveillanceSearch,
  serology: SerologySearch,
  experiment: ExperimentSearch,
};

export default async function AdvancedSearchPage({ params }: Props) {
  const { type: slug } = await params;
  const searchType = typeForSlug(slug);
  if (!searchType) notFound();
  const SearchForm = searchForms[searchType.id];

  return (
    <section>
      <div className="mb-6">
        <h1 className="text-2xl font-bold">{searchType.typeTitle} Advanced Search</h1>
        <p className="text-sm text-muted-foreground">
          Use the fields below to build a precise search, then click Search to view results.
        </p>
      </div>
      <SearchForm />
    </section>
  );
}
