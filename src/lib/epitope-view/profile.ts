import type { ResourceCollectionProfile } from "@/components/views/resource-collection";
import { epitopeHref } from "@/lib/views/hrefs";
import { epitopeAssayMetadata, epitopeMetadata } from "./fields";
import { epitopeStructuralRql } from "./query";
import type { EpitopeViewRecord } from "./schema";

const epitopeColumns = epitopeMetadata.columns;
const epitopeDetailFields = epitopeMetadata.detailFields;
const epitopeFacets = epitopeMetadata.facets;

export const epitopeAssayColumns = epitopeAssayMetadata.columns;

export const epitopeCollectionProfile: ResourceCollectionProfile<EpitopeViewRecord> = {
  resource: "epitope",
  label: "Epitopes",
  idField: "epitope_id",
  columns: epitopeColumns,
  detailFields: epitopeDetailFields,
  basePredicate: "eq(epitope_id,*)",
  buildStructuralRql: epitopeStructuralRql,
  facets: epitopeFacets,
  rowHref: (row) => epitopeHref(row.epitope_id),
  rowLinkField: "epitope_id",
};
