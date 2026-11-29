import { render, screen } from "@testing-library/react";
import type { CollectionState } from "@/lib/views/collection-state";

vi.mock("../feature-collection", () => ({
  FeatureCollection: ({ initialState }: { initialState: CollectionState }) => (
    <output data-testid="filters">{JSON.stringify(initialState.filters)}</output>
  ),
}));

import FeatureCollectionPage from "../page";

async function renderedFilters(searchParams: Record<string, string>) {
  render(
    await FeatureCollectionPage({
      searchParams: Promise.resolve(searchParams),
    }),
  );
  return JSON.parse(screen.getByTestId("filters").textContent) as unknown;
}

describe("Feature collection route", () => {
  it("selects legacy FeatureList's annotation=PATRIC default", async () => {
    await expect(renderedFilters({ keyword: "Dnak" })).resolves.toEqual({
      annotation: ["PATRIC"],
    });
  });
});
