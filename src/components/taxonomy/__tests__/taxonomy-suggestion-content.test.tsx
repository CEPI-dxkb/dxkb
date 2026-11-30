import { render, screen } from "@testing-library/react";

import { TaxonomySuggestionContent } from "@/components/taxonomy/taxonomy-suggestion-content";

describe("TaxonomySuggestionContent", () => {
  it("prioritizes errors over loading and empty states", () => {
    render(
      <TaxonomySuggestionContent
        results={[]}
        loading
        error="service unavailable"
        emptyMessage="No results"
        renderPrimary={(item) => item.taxon_name}
        onSelect={vi.fn()}
      />,
    );

    expect(screen.getByRole("alert")).toHaveTextContent("service unavailable");
    expect(screen.queryByText("Searching...")).not.toBeInTheDocument();
    expect(screen.queryByText("No results")).not.toBeInTheDocument();
  });
});
