import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { ApiCallError } from "@/lib/api/types";

import { KeptDataAlert } from "../kept-data-alert";

function renderAlert(
  overrides: Partial<Parameters<typeof KeptDataAlert>[0]> = {},
) {
  const onRetry = vi.fn();
  render(
    <KeptDataAlert
      error={
        new ApiCallError({
          message: "GoWe did not respond within 30 s.",
          status: 504,
          code: "upstream",
        })
      }
      fallbackMessage="GoWe did not return this."
      kept="state"
      lastUpdated="14:03:09"
      retryingAutomatically
      retrying={false}
      onRetry={onRetry}
      {...overrides}
    />,
  );
  return { onRetry };
}

describe("KeptDataAlert", () => {
  it("says when the kept data is from, shows the real error, and retries on click", async () => {
    const { onRetry } = renderAlert();

    expect(screen.getByRole("status")).toHaveTextContent(
      "Could not reach GoWe on the last update — showing the last known state from 14:03:09. Retrying automatically.",
    );
    expect(
      screen.getByText("GoWe did not respond within 30 s."),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("names what is kept, and drops the automatic-retry sentence when nothing polls", () => {
    renderAlert({ kept: "list", retryingAutomatically: false });

    const alert = screen.getByRole("status");
    expect(alert).toHaveTextContent("showing the last known list from 14:03:09.");
    expect(alert).not.toHaveTextContent("Retrying automatically");
  });

  it("falls back to the given text for an error with no message", () => {
    renderAlert({ error: new Error("") });

    expect(screen.getByText("GoWe did not return this.")).toBeInTheDocument();
  });
});
