import type { JsonOverride } from "../../mocks/backends";
import {
  buildGatewayCollectionEnvelope,
  type FacetCount,
} from "@/lib/e2e-fixtures/envelopes";
import { genomeFeatureRecord, genomeRecord } from "@/lib/e2e-fixtures/records";

/**
 * The ids of the first row of the list a search opens: the genome, and the
 * feature a Protein search lists, which the mocked Data API answers every read
 * with. A spec or page object names a row from here, not by literal, so a
 * change to the fixture records moves it along.
 */
export const influenzaListRowIds = {
  genome: genomeRecord.genome_id,
  feature: genomeFeatureRecord.feature_id,
} as const;

/**
 * What the Influenza Search form's option lists hold, by the Data API field
 * each one counts (`fluOptionSources` in `option-lists.ts`). Small and fixed,
 * so a spec picks from a list it can name; the blank bucket and `Mixed` are
 * the junk the real facets carry, which the form's cleaning drops.
 */
const influenzaFacetValues: Readonly<Record<string, FacetCount[]>> = {
  subtype: [
    { value: "H5N1", count: 35_430 },
    { value: "H3N2", count: 22_150 },
    { value: "H1N1", count: 18_020 },
    { value: "Mixed", count: 3 },
  ],
  geographic_group: [
    { value: "Asia", count: 41_000 },
    { value: "Europe", count: 28_500 },
    { value: "North America", count: 66_200 },
  ],
  isolation_country: [
    { value: "Canada", count: 9_100 },
    { value: "USA", count: 61_000 },
  ],
  host_common_name: [
    { value: "", count: 40 },
    { value: "Chicken", count: 12_345 },
    { value: "Duck", count: 5_120 },
    { value: "Human", count: 98_000 },
    { value: "Swine", count: 7_001 },
  ],
  season: [
    { value: "57-58", count: 12 },
    { value: "2023-24", count: 4_500 },
  ],
  state_province: [{ value: "California", count: 300 }],
  h5_clade: [{ value: "2.3.4.4b", count: 8_000 }],
  subclade: [{ value: "B.3.13", count: 70 }],
  isolation_source: [{ value: "Nasal swab", count: 600 }],
  passage: [{ value: "Egg", count: 90 }],
  gene: [{ value: "HA", count: 500 }],
  product: [{ value: "Hemagglutinin", count: 500 }],
};

/**
 * The form's option lists: the browser's `/api/data/genome` and
 * `/api/data/genome_feature` reads that carry `facetLimit`, which only these
 * lists send (the collection views' facet reads do not), one `facet=<field>`
 * each. Put it before the genome bundles, whose GET would answer a list with
 * the genome rows and no values.
 */
export const influenzaOptionOverrides: JsonOverride[] = [
  {
    url: /\/api\/data\/genome(?:_feature)?\?(?=[^#]*[?&]facetLimit=)/,
    method: "GET",
    body: ({ requestUrl }) => {
      const requested = new URL(requestUrl).searchParams.getAll("facet");
      return buildGatewayCollectionEnvelope([], {
        facets: Object.fromEntries(
          requested.map((field) => [field, influenzaFacetValues[field] ?? []]),
        ),
        pageSize: 1,
      });
    },
  },
];
