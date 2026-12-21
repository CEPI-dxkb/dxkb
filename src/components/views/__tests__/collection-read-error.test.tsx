import { render, screen } from "@testing-library/react";
import { DataRepositoryError } from "@/lib/data-api";
import { createQueryClientWrapper } from "@/test-helpers/react";
import {
  CollectionReadError,
  ScopeRefusalNote,
  scopeRefusalOf,
} from "../collection-read-error";

vi.mock("next/navigation", () => ({
  usePathname: () => "/organisms/viruses",
}));

const refusal = new DataRepositoryError(
  "This query matches 13,501,461 genomes.",
  400,
  "join_too_broad",
  undefined,
  {
    details: { genomeCount: 13501461, limit: 150000 },
    upstreamStatus: 400,
    reference: "a6be00dd2bee1103-ORD",
  },
);
const failure = new DataRepositoryError(
  "Data API did not respond",
  502,
  "upstream_error",
);

function renderError(
  error: unknown,
  placement: "table" | "strip",
  onRetry = vi.fn(),
) {
  return render(
    <CollectionReadError
      error={error}
      message="The message"
      label="genomes"
      retrying={false}
      onRetry={onRetry}
      placement={placement}
    />,
    { wrapper: createQueryClientWrapper() },
  );
}

describe("scopeRefusalOf", () => {
  it("reads the sizes of a too-broad refusal and nothing from any other error", () => {
    expect(scopeRefusalOf(refusal)).toEqual({
      genomeCount: 13501461,
      limit: 150000,
    });
    expect(scopeRefusalOf(failure)).toBeUndefined();
    expect(scopeRefusalOf(new Error("x"))).toBeUndefined();
  });
});

describe("CollectionReadError", () => {
  it("fills the table with a failure callout and a Retry", () => {
    renderError(failure, "table");
    expect(screen.getByText("Could not load genomes")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });

  it("fills the table with the scope notice and no Retry for a refusal", () => {
    renderError(refusal, "table");
    expect(
      screen.getByText("Too many genomes for this table"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
  });

  it("sits in the card's alert strip as plain text above rows still held", () => {
    renderError(failure, "strip");
    expect(screen.getByRole("alert")).toHaveTextContent("The message");
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("keeps the notice and no Retry in the strip for a refusal", () => {
    renderError(refusal, "strip");
    expect(
      screen.getByText("Too many genomes for this table"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
  });
});

describe("ScopeRefusalNote", () => {
  it("gives the size of the refused scope, and nothing for another failure", () => {
    const { container, rerender } = render(<ScopeRefusalNote error={refusal} />);
    expect(container).toHaveTextContent(
      "13,501,461 genomes in scope · limit 150,000",
    );
    rerender(<ScopeRefusalNote error={failure} />);
    expect(container).toBeEmptyDOMElement();
  });
});
