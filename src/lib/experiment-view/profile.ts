import type { ResourceCollectionProfile } from "@/components/views/resource-collection";
import { experimentHref } from "@/lib/views/hrefs";
import { guideUrls } from "@/lib/guides/guide-urls";
import { biosetMetadata, experimentMetadata } from "./fields";
import { biosetStructuralRql, experimentStructuralRql } from "./query";
import type { ExperimentViewRecord } from "./schema";

const experimentColumns = experimentMetadata.columns;
const experimentDetailFields = experimentMetadata.detailFields;
const experimentFacets = experimentMetadata.facets;
const biosetColumns = biosetMetadata.columns;
const biosetDetailFields = biosetMetadata.detailFields;
const biosetFacets = biosetMetadata.facets;

export const experimentCollectionProfile: ResourceCollectionProfile<ExperimentViewRecord> =
  {
    resource: "experiment",
    label: "Experiments",
    idField: "exp_id",
    columns: experimentColumns,
    detailFields: experimentDetailFields,
    basePredicate: "eq(exp_id,*)",
    guideUrl: guideUrls.experiments,
    buildStructuralRql: experimentStructuralRql,
    facets: experimentFacets,
    rowHref: (row) => experimentHref(row.exp_id),
    rowLinkField: "exp_id",
  };

export const biosetCollectionProfile: ResourceCollectionProfile<
  Record<string, unknown>
> = {
  resource: "bioset",
  label: "Biosets",
  idField: "bioset_id",
  columns: biosetColumns,
  detailFields: biosetDetailFields,
  basePredicate: "eq(bioset_id,*)",
  buildStructuralRql: biosetStructuralRql,
  guideUrl: guideUrls.experiments,
  facets: biosetFacets,
};
