import { useQuery } from "@tanstack/react-query";
import { DataRepository } from "@/lib/data-api/client";
import { memberQueryOptions } from "@/lib/data-api/query-options";
import { featureMetadata } from "@/lib/feature-view/fields";

const repository = new DataRepository();

/**
 * The `genome_feature` record of one hit's `fig|` subject, read by `patric_id`; pass `null` for anything else and
 * nothing is sent. A feature record never changes while the page is open, so each subject is read once.
 */
export function useBlastFeatureDetail(subjectId: string | null) {
  return useQuery({
    ...memberQueryOptions(repository, "genome_feature", {
      id: subjectId ?? "",
      idField: "patric_id",
      fields: [...featureMetadata.detailFields],
    }),
    enabled: subjectId !== null,
    staleTime: Infinity,
  });
}
