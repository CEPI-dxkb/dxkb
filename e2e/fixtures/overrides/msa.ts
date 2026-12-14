import type { JsonOverride } from "../../mocks/backends";
import { escapeRegExp } from "../../support/regexp";

/**
 * The MSA viewer's fixtures: a small aligned protein FASTA (6 sequences × 40
 * columns) at `/e2e-test-user@patricbrc.org/home/test.afa`, and the FastTree
 * Newick the viewer derives beside it (`test_fasttree.nwk`) over the same ids.
 */

/** `/viewer/msa/<path>` with the `@` encoded, as a link built elsewhere may carry it. */
export const msaViewerUrl =
  "/viewer/msa/e2e-test-user%40patricbrc.org/home/test.afa";

const msaSequenceIds = ["seq1", "seq2", "seq3", "seq4", "seq5", "seq6"];

const msaSequences = [
  "MKVLAAGIVGLLLAQSAFAEETPKAEVKTGDLSYEKLLGA",
  "MKVLAAGIVGLLIAQSAFAEETPKAE--TGDLSYEKLLGA",
  "MRVLTAGIVGLLLAQSAYAEETPKSEVKTGDLSYEKVLGA",
  "MRVLTAGIVGLLLSQSAYAEDTPKSEVKSGDLSYDKVLGA",
  "MKILAAGVVGLLLAQSAFAEETP--EVKTGNLSYEKLLGS",
  "MKVLAAGIVGLMLAQSTFAEETPKAEIKTGDLTYEKLLGA",
];

const msaFasta = `${msaSequenceIds
  .map((id, index) => `>${id}\n${msaSequences[index]}`)
  .join("\n")}\n`;

const msaNewick =
  "((seq1:0.1,seq2:0.2):0.05,(seq3:0.1,(seq4:0.1,seq5:0.2):0.1):0.05,seq6:0.3);\n";

/** A tree whose leaf names share nothing with `msaSequenceIds`. */
export const msaUnmatchedNewick = "((leafA:0.1,leafB:0.2):0.05,leafC:0.3);\n";

/** A tree path the preview route answers with a 404. */
export const msaMissingTreePath =
  "/e2e-test-user@patricbrc.org/home/missing.nwk";

export const msaMissingTreeError = "Object not found: missing.nwk";

/** `/api/workspace/preview/` reads of a path ending in `suffix` (no query string). */
function previewOf(suffix: string): RegExp {
  const escaped = escapeRegExp(suffix);
  return new RegExp(`/api/workspace/preview/.*${escaped}(\\?|$)`);
}

/**
 * The preview reads of the alignment, its derived tree and the missing tree.
 * List them before `workspaceOverrides`, whose generic preview answer is JSON
 * and would win otherwise (first match wins).
 */
export function msaViewerOverrides(
  options: { tree?: string } = {},
): JsonOverride[] {
  return [
    {
      url: previewOf("/missing.nwk"),
      method: "GET",
      status: 404,
      body: { error: msaMissingTreeError },
    },
    {
      url: previewOf("/test.afa"),
      method: "GET",
      body: msaFasta,
      contentType: "text/plain",
    },
    {
      url: previewOf("/test_fasttree.nwk"),
      method: "GET",
      body: options.tree ?? msaNewick,
      contentType: "text/plain",
    },
  ];
}
