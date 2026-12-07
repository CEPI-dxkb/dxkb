import type { ResourceCollectionProfile } from "@/components/views/resource-collection";
import { encodePathSegment } from "@/lib/url";
import { genomeMetadata } from "./fields";
import { genomeStructuralRql } from "./query";
import type { GenomeViewRecord } from "./schema";

const genomeColumns = genomeMetadata.columns;
const genomeDetailFields = genomeMetadata.detailFields;
const genomeFacets = genomeMetadata.facets;

export const genomeCollectionProfile: ResourceCollectionProfile<GenomeViewRecord> =
  {
    resource: "genome",
    label: "Genomes",
    idField: "genome_id",
    columns: genomeColumns,
    detailFields: genomeDetailFields,
    basePredicate: "eq(genome_id,*)",
    buildStructuralRql: genomeStructuralRql,
    facets: genomeFacets,
    rowHref: (row) =>
      row.genome_id
        ? `/genome/${encodePathSegment(row.genome_id)}`
        : undefined,
    rowLinkField: "genome_name",
  };
