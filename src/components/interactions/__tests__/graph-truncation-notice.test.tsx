import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { stubNumberLocale } from "@/test-helpers/number-locale";

import {
  GraphTruncationNotice,
  graphTruncationTitle,
} from "../graph-truncation-notice";

const reason =
  "The graph can't draw them all. Narrow with search or Filters, or use the Table to see every interaction.";

describe("graphTruncationTitle", () => {
  it("names only the limit while the total is not known", () => {
    expect(graphTruncationTitle(10_000)).toBe(
      "Showing the first 10,000 interactions",
    );
  });

  it("names the total beside the limit once it is known", () => {
    expect(graphTruncationTitle(10_000, 46_888)).toBe(
      "Showing the first 10,000 of 46,888 interactions",
    );
  });
});

describe("graphTruncationTitle in another locale", () => {
  it("still writes the counts with a comma", () => {
    stubNumberLocale("de-DE");

    expect(graphTruncationTitle(10_000)).toBe(
      "Showing the first 10,000 interactions",
    );
    expect(graphTruncationTitle(10_000, 46_888)).toBe(
      "Showing the first 10,000 of 46,888 interactions",
    );
  });
});

describe("GraphTruncationNotice", () => {
  it("is a polite status, not an alert", () => {
    render(<GraphTruncationNotice limit={10_000} total={46_888} />);

    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("keeps the reason closed until it is asked for, then says it in one sentence", async () => {
    const user = userEvent.setup();
    render(<GraphTruncationNotice limit={10_000} total={46_888} />);
    expect(screen.queryByText(reason)).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Why/ }));

    expect(await screen.findByText(reason)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Why/ })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
  });

  it("names the opened reason by the title beside the trigger", async () => {
    const user = userEvent.setup();
    render(<GraphTruncationNotice limit={10_000} total={46_888} />);

    await user.click(screen.getByRole("button", { name: /Why/ }));

    const popup = await screen.findByRole("dialog", {
      name: "Showing the first 10,000 of 46,888 interactions",
    });
    expect(popup).toHaveTextContent(reason);
  });
});
