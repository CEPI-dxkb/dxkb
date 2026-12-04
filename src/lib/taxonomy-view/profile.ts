import type { ResourceCollectionProfile } from "@/components/views";
import { taxonomyHref } from "@/lib/views/hrefs";
import { guideUrls } from "@/lib/guides/guide-urls";
import { taxonomyMetadata } from "./fields";
import { taxonomyStructuralRql } from "./query";
import type { TaxonomyViewRecord } from "./schema";

const taxonomyColumns = taxonomyMetadata.columns;
const taxonomyDetailFields = taxonomyMetadata.detailFields;
const taxonomyFacets = taxonomyMetadata.facets;

export const taxonomyCollectionProfile: ResourceCollectionProfile<TaxonomyViewRecord> = {
  resource: "taxonomy",
  label: "Taxa",
  idField: "taxon_id",
  columns: taxonomyColumns,
  detailFields: taxonomyDetailFields,
  basePredicate: "eq(taxon_id,*)",
  guideUrl: guideUrls.taxonomy,
  buildStructuralRql: taxonomyStructuralRql,
  serverKeywordMode: "exact",
  facets: taxonomyFacets,
  rowHref: (row) => taxonomyHref(row.taxon_id),
  rowLinkFields: ["taxon_id", "taxon_name"],
};
