import { render, screen } from "@testing-library/react";

vi.mock("../taxonomy-collection", async () => {
  const { useState } = await import("react");
  return {
    TaxonomyCollection: ({ initialState }: { initialState: unknown }) => {
      const [mountedWith] = useState(() => JSON.stringify(initialState));
      return (
        <div data-testid="state" data-mounted-with={mountedWith}>
          {JSON.stringify(initialState)}
        </div>
      );
    },
  };
});

import TaxonomyCollectionPage from "../page";

describe("Taxonomy collection route", () => {
  it("keeps the collection mounted across queries, so its open menus survive a pick", async () => {
    const { rerender } = render(
      await TaxonomyCollectionPage({
        searchParams: Promise.resolve({ taxon_id: "10239" }),
      }),
    );
    const collection = screen.getByTestId("state");

    rerender(
      await TaxonomyCollectionPage({
        searchParams: Promise.resolve({ taxon_id: "11520", page: "2" }),
      }),
    );

    expect(screen.getByTestId("state")).toBe(collection);
    expect(collection).toHaveTextContent('"taxon_id":["11520"]');
    expect(collection).toHaveTextContent('"page":2');
    expect(collection.dataset.mountedWith).toContain('"taxon_id":["10239"]');
  });
});
