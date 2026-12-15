import { maxRqlInValues } from "@/lib/data-api/limits";
import { isOpenableListHref } from "@/lib/views/collection-selection";
import { genomesHrefFromIds } from "@/lib/views/hrefs";

export type GenomeGroupHrefResult =
  | { ok: true; href: string }
  | { ok: false; message: string };

/**
 * The Genome list scoped to a genome group's members, the React counterpart of
 * BV-BRC's `/view/GenomeGroup/<path>`. It delegates to `genomesHrefFromIds`,
 * the builder the table selection's GENOMES action uses, so both open the same
 * link; the list lands on its Genomes tab by default, not Overview, whose
 * charts read the Data API without the user's token and would miss a group's
 * private genomes. The list's RQL takes explicit ids only (no
 * `GenomeGroup(path)`), capped at `maxRqlInValues`, so an empty or oversized
 * group is a message instead, as is a link too long to open safely.
 */
export function genomeGroupHref(
  genomeIds: readonly string[],
): GenomeGroupHrefResult {
  const ids = [...new Set(genomeIds.filter((id) => id.trim() !== ""))];
  if (ids.length === 0) {
    return { ok: false, message: "This genome group has no genomes." };
  }
  if (ids.length > maxRqlInValues) {
    return {
      ok: false,
      message: `This genome group has ${ids.length.toLocaleString()} genomes; the genome view can show up to ${maxRqlInValues.toLocaleString()}.`,
    };
  }
  const href = genomesHrefFromIds(ids);
  if (!isOpenableListHref(href)) {
    return {
      ok: false,
      message:
        "This genome group has too many genome IDs to open safely; the link would be too long.",
    };
  }
  return { ok: true, href };
}
