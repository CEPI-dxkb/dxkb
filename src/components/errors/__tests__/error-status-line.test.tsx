import { render, screen } from "@testing-library/react";
import { DataRepositoryError } from "@/lib/data-api/client";
import { ErrorStatusLine, errorStatusText } from "../error-status-line";

describe("errorStatusText", () => {
  it("names the data service's own status and its reference", () => {
    const error = new DataRepositoryError("x", 502, "upstream_error", undefined, {
      upstreamStatus: 500,
      reference: "a6be00dd2bee1103-ORD",
    });
    expect(errorStatusText(error)).toBe(
      "HTTP 500 · Reference a6be00dd2bee1103-ORD",
    );
  });

  it("falls back to the route's status and leaves out a missing reference", () => {
    expect(
      errorStatusText(new DataRepositoryError("x", 504, "upstream_timeout")),
    ).toBe("HTTP 504");
  });

  it("says nothing for an error that did not come from the data routes", () => {
    expect(errorStatusText(new Error("x"))).toBeUndefined();
    expect(errorStatusText("x")).toBeUndefined();
  });
});

describe("ErrorStatusLine", () => {
  it("renders nothing without a repository error", () => {
    const { container } = render(<ErrorStatusLine error={new Error("x")} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders the status text", () => {
    render(
      <ErrorStatusLine
        error={new DataRepositoryError("x", 400, "join_too_broad")}
      />,
    );
    expect(screen.getByText("HTTP 400")).toBeInTheDocument();
  });
});
