import { render, screen } from "@testing-library/react";
import { PageHelpButton } from "../page-help-button";

describe("PageHelpButton", () => {
  it("renders nothing without a guide", () => {
    const { container } = render(<PageHelpButton />);
    expect(container).toBeEmptyDOMElement();
  });

  it("links to the guide in a new tab without an opener or a referrer", () => {
    render(<PageHelpButton guideUrl="https://example.test/guide.html" />);
    const link = screen.getByRole("link", {
      name: "User guide (opens in a new tab)",
    });
    expect(link).toHaveAttribute("href", "https://example.test/guide.html");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("hides the icon from assistive technology", () => {
    const { container } = render(
      <PageHelpButton guideUrl="https://example.test/guide.html" />,
    );
    expect(container.querySelector("svg")).toHaveAttribute(
      "aria-hidden",
      "true",
    );
  });

  it("passes a className through to the link", () => {
    render(
      <PageHelpButton
        guideUrl="https://example.test/guide.html"
        className="self-start"
      />,
    );
    expect(
      screen.getByRole("link", { name: "User guide (opens in a new tab)" }),
    ).toHaveClass("self-start");
  });

  it("draws the 24px compact button for the header's label row, the 32px one otherwise", () => {
    const { rerender } = render(
      <PageHelpButton guideUrl="https://example.test/guide.html" />,
    );
    const name = "User guide (opens in a new tab)";
    expect(screen.getByRole("link", { name })).toHaveClass("size-8");
    rerender(
      <PageHelpButton guideUrl="https://example.test/guide.html" compact />,
    );
    const compact = screen.getByRole("link", { name });
    expect(compact).toHaveClass("size-6");
    expect(compact).not.toHaveClass("size-8");
    expect(compact.querySelector("svg")).toHaveClass("size-4");
  });
});
