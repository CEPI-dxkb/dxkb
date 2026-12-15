import type { JsonOverride } from "../../mocks/backends";
import { buildGatewayCollectionEnvelope } from "@/lib/e2e-fixtures/envelopes";
import { epitopeRecord, taxonomyRecord } from "@/lib/e2e-fixtures/records";

/**
 * One page of four epitopes, for the collection's keyboard cursor (which
 * needs rows to move between) and its footer's all-results selection (which
 * needs more results than the page holds).
 */
export const epitopePageRows = [1, 2, 3, 4].map((number) => ({
  ...epitopeRecord,
  epitope_id: String(15779 + number),
  epitope_sequence: `PEPTIDE${String(number)}`,
}));

/**
 * `/epitope` with `epitopePageRows` as page 1 of `total` results, and the
 * detail panel's member read answering with the row its `id` names. List
 * them before a broad aggregate (`a11yBackendOverrides`), whose single-row
 * epitope answer they replace.
 */
export function buildEpitopePageOverrides(total = 401): JsonOverride[] {
  return [
    {
      url: /\/api\/data\/epitope\?(?=[^#]*operation=member(?:&|$))/,
      method: "GET",
      body: ({ requestUrl }) => {
        const id = new URL(requestUrl).searchParams.get("id");
        return {
          row:
            epitopePageRows.find((row) => row.epitope_id === id) ??
            epitopePageRows[0],
        };
      },
    },
    {
      url: /\/api\/data\/epitope\?(?=[^#]*operation=collection(?:&|$))/,
      method: "GET",
      body: buildGatewayCollectionEnvelope(epitopePageRows, { total }),
    },
  ];
}

/**
 * `/taxonomy`'s page-1 rows read answered with the scenario's one Taxon as
 * page 1 of two results, so the footer offers "Select all 2 results" (it does
 * only while more results exist than the page shows). Facet counts (`facet=`)
 * and the all-matching count (no `page`) fall through to
 * `taxonomyScenarioOverrides`, which it must precede.
 */
export const taxonomyOfTwoResultsOverride: JsonOverride = {
  url: /\/api\/data\/taxonomy(?=\?)(?=[^#]*[?&]operation=collection(?:&|$))(?=[^#]*[?&]page=1(?:&|$))(?![^#]*[?&]facet=)/,
  method: "GET",
  body: buildGatewayCollectionEnvelope([taxonomyRecord], { total: 2 }),
};
