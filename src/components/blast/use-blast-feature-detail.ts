import { useQuery } from "@tanstack/react-query";
import { DataRepository } from "@/lib/data-api/client";
import { memberQueryOptions } from "@/lib/data-api/query-options";
import { featureMetadata } from "@/lib/feature-view/fields";

const repository = new DataRepository();

/**
 * The full `genome_feature` record of one BLAST hit's subject, read by its
 * `patric_id` (the `fig|` id) with the fields the Features detail panel shows.
 * Pass the subject id only for a single selected hit whose subject is a `fig|`
 * feature, and `null` otherwise: a null id sends nothing. A feature record
 * never changes while the page is open, so each subject is read once and
 * selecting a hit again shows it at once.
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
