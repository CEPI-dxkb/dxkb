import type { ResourceCollectionProfile } from "@/components/views/resource-collection";
import { featureHref } from "@/lib/views/hrefs";
import { featureMetadata } from "./fields";
import { featureDownloadSpec, featureStructuralRql } from "./query";
import type { FeatureViewRecord } from "./schema";

const featureColumns = featureMetadata.columns;
const featureDetailFields = featureMetadata.detailFields;
const featureFacets = featureMetadata.facets;

export const featureCollectionProfile: ResourceCollectionProfile<FeatureViewRecord> = {
  resource: "genome_feature",
  label: "Features",
  idField: "feature_id",
  columns: featureColumns,
  detailFields: featureDetailFields,
  basePredicate: "eq(feature_id,*)",
  buildStructuralRql: featureStructuralRql,
  facets: featureFacets,
  rowHref: (row) => row.feature_id ? featureHref(row.feature_id) : undefined,
  rowLinkField: "patric_id",
  download: featureDownloadSpec,
};
