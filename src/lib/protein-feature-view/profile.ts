import type { ResourceCollectionProfile } from "@/components/views";
import { featureHref } from "@/lib/views/hrefs";
import { guideUrls } from "@/lib/guides/guide-urls";
import { proteinFeatureMetadata } from "./fields";
import { proteinFeatureStructuralRql } from "./query";
import type { ProteinFeatureViewRecord } from "./schema";

const proteinFeatureColumns = proteinFeatureMetadata.columns;
const proteinFeatureDetailFields = proteinFeatureMetadata.detailFields;
const proteinFeatureFacets = proteinFeatureMetadata.facets;

export const proteinFeatureCollectionProfile: ResourceCollectionProfile<ProteinFeatureViewRecord> =
  {
    resource: "protein_feature",
    label: "Domains and Motifs",
    idField: "id",
    columns: proteinFeatureColumns,
    detailFields: proteinFeatureDetailFields,
    basePredicate: "eq(id,*)",
    buildStructuralRql: proteinFeatureStructuralRql,
    facets: proteinFeatureFacets,
    guideUrl: guideUrls.domainsAndMotifs,
    rowHref: (row) => {
      const featureId = row.feature_id ?? row.patric_id;
      return featureId ? featureHref(featureId) : undefined;
    },
    rowLinkField: "patric_id",
  };
