import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { epitopeCollectionOptions, epitopeCollectionProfile } from "@/lib/epitope-view";
import {
  experimentCollectionOptions,
  experimentCollectionProfile,
} from "@/lib/experiment-view";
import {
  featureCollectionOptions,
  featureCollectionProfile,
  featureListCollectionOptions,
  parseFeatureCollectionState,
  taxonFeaturesCollectionOptions,
} from "@/lib/feature-view";
import {
  genomeCollectionOptions,
  genomeCollectionProfile,
} from "@/lib/genome-view";
import {
  proteinFeatureCollectionOptions,
  proteinFeatureCollectionProfile,
} from "@/lib/protein-feature-view";
import {
  proteinStructureCollectionOptions,
  proteinStructureCollectionProfile,
} from "@/lib/protein-structure-view";
import {
  serologyCollectionOptions,
  serologyCollectionProfile,
} from "@/lib/serology-view";
import {
  strainCollectionOptions,
  strainCollectionProfile,
} from "@/lib/strain-view";
import {
  surveillanceCollectionOptions,
  surveillanceCollectionProfile,
} from "@/lib/surveillance-view";
import {
  taxonomyCollectionOptions,
  taxonomyCollectionProfile,
} from "@/lib/taxonomy-view";
import {
  facetCountState,
  parseCollectionState,
  type CollectionStateOptions,
} from "@/lib/views/collection-state";
import { collectionDownloadFileNameBase } from "@/lib/views/download-name";

/**
 * `ResourceCollection` names a download from `(facetState ?? state).filters`,
 * and a view's untouched default filter must not become a part of it
 * (`genomes_public`). A wrapper stays out of that trap in one of two ways:
 * it passes `facetState={facetCountState(...)}`, which drops the untouched
 * defaults, or its options declare no default filter.
 */
const viewsDir = path.resolve(__dirname, "..");
const wrapperFiles = readdirSync(viewsDir).filter(
  (file) =>
    file.endsWith("-resource-collection.tsx") &&
    readFileSync(path.join(viewsDir, file), "utf8").includes(
      "useCollectionUrlState(",
    ),
);

/** The wrappers that pass no `facetState`, each with the options it parses its URL with. */
const wrappersWithoutFacetState: readonly (readonly [
  file: string,
  label: string,
  options: CollectionStateOptions,
  expectedBase: string,
])[] = [
  [
    "epitope-resource-collection.tsx",
    epitopeCollectionProfile.label,
    epitopeCollectionOptions,
    "epitopes",
  ],
  [
    "experiment-resource-collection.tsx",
    experimentCollectionProfile.label,
    experimentCollectionOptions,
    "experiments",
  ],
  [
    "genome-resource-collection.tsx",
    genomeCollectionProfile.label,
    genomeCollectionOptions,
    "genomes",
  ],
  [
    "protein-feature-resource-collection.tsx",
    proteinFeatureCollectionProfile.label,
    proteinFeatureCollectionOptions,
    "domains-and-motifs",
  ],
  [
    "protein-structure-resource-collection.tsx",
    proteinStructureCollectionProfile.label,
    proteinStructureCollectionOptions,
    "protein-structures",
  ],
  [
    "serology-resource-collection.tsx",
    serologyCollectionProfile.label,
    serologyCollectionOptions,
    "serology",
  ],
  [
    "strain-resource-collection.tsx",
    strainCollectionProfile.label,
    strainCollectionOptions,
    "strains",
  ],
  [
    "surveillance-resource-collection.tsx",
    surveillanceCollectionProfile.label,
    surveillanceCollectionOptions,
    "surveillance",
  ],
  [
    "taxonomy-resource-collection.tsx",
    taxonomyCollectionProfile.label,
    taxonomyCollectionOptions,
    "taxa",
  ],
];

describe("a default view is named by its label alone", () => {
  it("lists every wrapper that passes no facetState, so a new one is audited", () => {
    const withoutFacetState = wrapperFiles.filter(
      (file) =>
        !readFileSync(path.join(viewsDir, file), "utf8").includes(
          "facetState={",
        ),
    );
    expect(withoutFacetState.sort()).toEqual(
      wrappersWithoutFacetState.map(([file]) => file).sort(),
    );
  });

  it.each(wrappersWithoutFacetState)(
    "%s declares no default filter, so its default URL carries none",
    (_file, label, options, expectedBase) => {
      expect(options.defaultFilters).toBeUndefined();
      const { filters } = parseCollectionState({}, options);
      expect(filters).toEqual({});
      expect(collectionDownloadFileNameBase({ label, filters })).toBe(
        expectedBase,
      );
    },
  );

  it.each([
    ["the Feature list's PATRIC default", featureListCollectionOptions],
    ["the taxon Features tab's empty annotation default", taxonFeaturesCollectionOptions],
    ["the embedded Features schema", featureCollectionOptions],
  ])("names %s view by its label alone, through facetState", (_name, options) => {
    const state = parseFeatureCollectionState({}, options);
    const { filters } = facetCountState(state, options);
    expect(filters).toEqual({});
    expect(
      collectionDownloadFileNameBase({
        label: featureCollectionProfile.label,
        filters,
      }),
    ).toBe("features");
  });

  it("would name the untouched PATRIC default without facetState, which is why Feature passes it", () => {
    const state = parseFeatureCollectionState({}, featureListCollectionOptions);
    expect(state.filters).toEqual({ annotation: ["PATRIC"] });
    expect(
      collectionDownloadFileNameBase({
        label: featureCollectionProfile.label,
        filters: state.filters,
      }),
    ).toBe("features_patric");
  });
});
