import { maxRqlInValues } from "@/lib/data-api/limits";
import { formatInteger } from "@/lib/number-format";
import { isOpenableListHref } from "@/lib/views/collection-selection";
import { genomesHrefFromIds } from "@/lib/views/hrefs";

export type GenomeGroupHrefResult =
  | { ok: true; href: string }
  | { ok: false; message: string };

/**
 * The Genome list for a genome group's members (BV-BRC's `/view/GenomeGroup/<path>`), built by
 * `genomesHrefFromIds` and landing on Genomes, not Overview, whose charts read the Data API
 * anonymously and would miss private genomes. Its RQL takes only explicit ids, capped at
 * `maxRqlInValues`, so an empty or oversized group is a message.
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
      message: `This genome group has ${formatInteger(ids.length)} genomes; the genome view can show up to ${formatInteger(maxRqlInValues)}.`,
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
