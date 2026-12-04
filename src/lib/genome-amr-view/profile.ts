import type { ResourceCollectionProfile } from "@/components/views";
import { guideUrls } from "@/lib/guides/guide-urls";
import { genomeAmrMetadata } from "./fields";
import { genomeAmrStructuralRql } from "./query";

export const genomeAmrCollectionProfile: ResourceCollectionProfile<
  Record<string, unknown>
> = {
  resource: "genome_amr",
  label: "AMR Phenotypes",
  idField: "id",
  columns: genomeAmrMetadata.columns,
  detailFields: genomeAmrMetadata.detailFields,
  basePredicate: "eq(id,*)",
  buildStructuralRql: genomeAmrStructuralRql,
  facets: genomeAmrMetadata.facets,
  guideUrl: guideUrls.amrPhenotypes,
};
