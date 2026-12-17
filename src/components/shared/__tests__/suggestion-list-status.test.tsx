import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { SuggestionListStatus } from "../suggestion-list-status";

function renderStatus(
  overrides: Partial<React.ComponentProps<typeof SuggestionListStatus>> = {},
) {
  return render(
    <SuggestionListStatus
      loading={false}
      error={null}
      empty={false}
      emptyMessage="Nothing here"
      {...overrides}
    >
      <button type="button">An option</button>
    </SuggestionListStatus>,
  );
}

describe("SuggestionListStatus", () => {
  it("draws its options when there is nothing to report", () => {
    renderStatus();

    expect(screen.getByRole("button", { name: "An option" })).toBeInTheDocument();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("announces a search in flight under the given label, in place of the options", () => {
    renderStatus({ loading: true, loadingLabel: "Loading..." });

    expect(screen.getByRole("status", { name: "Loading" })).toBeInTheDocument();
    expect(screen.getByText("Loading...")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "An option" })).toBeNull();
  });

  it("shows the failure with a Retry, ahead of loading and empty", async () => {
    const onRetry = vi.fn();
    renderStatus({ loading: true, empty: true, error: "Search down", onRetry });

    expect(screen.getByRole("alert")).toHaveTextContent("Search down");
    expect(screen.queryByText("Searching...")).toBeNull();
    expect(screen.queryByText("Nothing here")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it("says what an empty list means", () => {
    renderStatus({ empty: true });

    expect(screen.getByText("Nothing here")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "An option" })).toBeNull();
  });

  it("draws nothing extra for an empty list with no message", () => {
    const { container } = render(
      <SuggestionListStatus
        loading={false}
        error={null}
        empty
        emptyMessage={null}
      >
        {null}
      </SuggestionListStatus>,
    );

    expect(container).toBeEmptyDOMElement();
  });
});
