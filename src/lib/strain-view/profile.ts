import type { ResourceCollectionProfile } from "@/components/views";
import { strainHref } from "@/lib/views/hrefs";
import { guideUrls } from "@/lib/guides/guide-urls";
import { strainMetadata } from "./fields";
import { strainStructuralRql } from "./query";
import type { StrainViewRecord } from "./schema";

const strainColumns = strainMetadata.columns;
const strainDetailFields = strainMetadata.detailFields;
const strainFacets = strainMetadata.facets;

export const strainCollectionProfile: ResourceCollectionProfile<StrainViewRecord> =
  {
    resource: "strain",
    label: "Strains",
    idField: "id",
    columns: strainColumns,
    detailFields: strainDetailFields,
    basePredicate: "eq(id,*)",
    buildStructuralRql: strainStructuralRql,
    facets: strainFacets,
    guideUrl: guideUrls.strains,
    rowHref: (row) => strainHref(row.id),
    rowLinkField: "strain",
  };
