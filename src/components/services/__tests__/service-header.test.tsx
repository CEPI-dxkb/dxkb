import { render, screen } from "@testing-library/react";
import { serviceCatalog } from "@/lib/services/catalog";
import { ServiceHeader } from "../service-header";

describe("ServiceHeader", () => {
  it("renders the shared header with the Service entity type and the info popup", () => {
    render(
      <ServiceHeader
        title="BLAST"
        description="Find similar sequences."
        infoPopupTitle="BLAST"
        infoPopupDescription="About BLAST"
        quickReferenceGuide="https://example.org/guide"
      />,
    );
    expect(
      screen.getByRole("heading", { level: 1, name: "BLAST" }),
    ).toHaveClass("sm:text-3xl");
    expect(screen.getByText("Service")).toHaveClass("text-foreground");
    expect(
      screen.getByRole("button", { name: "More info: BLAST" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Quick Reference Guide/ }),
    ).toHaveAttribute("href", "https://example.org/guide");
  });

  it("omits the info popup when no popup copy is given", () => {
    render(<ServiceHeader title="Services" description="All services." />);
    expect(
      screen.queryByRole("button", { name: /More info/ }),
    ).not.toBeInTheDocument();
  });

  it("shows the version badge beside the title, and nothing without one", () => {
    const { rerender } = render(
      <ServiceHeader title="BLAST" description="d" version="v2.1" />,
    );
    expect(screen.getByText("v2.1")).toBeInTheDocument();

    rerender(<ServiceHeader title="BLAST" description="d" />);
    expect(screen.queryByText("v2.1")).not.toBeInTheDocument();
  });

  it("keeps the frame off the header and the gap below it, as the old service header had", () => {
    const { container } = render(
      <ServiceHeader title="BLAST" description="d" />,
    );
    // Not `getByRole("banner")`: a `<header>` inside `<main>` has no banner role.
    const header = container.querySelector("header");
    expect(header).toHaveClass("mb-6");
    expect(header).not.toHaveClass("border");
  });

  // The old header's description was 16px (the body size, 24px line height)
  // and `PageHeader`'s description wrapper alone is `text-sm`. The old
  // description's `mb-4` collapsed into the header's `mb-6` (24px below, not
  // 40: block margins collapse), whereas `PageHeader` is a flex container that
  // contains its children's margins, so a `mb-4` here would add up to 40px.
  it("keeps the description at 16px and adds no margin under it", () => {
    render(<ServiceHeader title="BLAST" description="Find." />);
    const description = screen.getByText(/^Find\./);
    expect(description.tagName).toBe("P");
    expect(description).toHaveClass("text-base");
    expect(description).not.toHaveClass("mb-4");
  });

  describe("resource links", () => {
    const guide = "https://example.org/guide";
    const tutorial = "https://example.org/tutorial";
    const video = "https://example.org/video";

    it("adds no 'For more information' sentence without links", () => {
      render(<ServiceHeader title="BLAST" description="Find." />);
      expect(screen.queryByRole("link")).not.toBeInTheDocument();
      expect(
        screen.queryByText(/For more information/),
      ).not.toBeInTheDocument();
    });

    it("names one link without a conjunction", () => {
      render(
        <ServiceHeader
          title="BLAST"
          description="Find."
          tutorial={tutorial}
        />,
      );
      expect(screen.getByText(/^Find\./)).toHaveTextContent(
        "Find.For more information, please see the Tutorial.",
      );
    });

    it("joins two links with ' and' and no comma", () => {
      render(
        <ServiceHeader
          title="BLAST"
          description="Find."
          quickReferenceGuide={guide}
          instructionalVideo={video}
        />,
      );
      expect(screen.getByText(/^Find\./)).toHaveTextContent(
        "Find.For more information, please see the Quick Reference Guide and Instructional Video.",
      );
    });

    it("joins three links with commas and ', and'", () => {
      render(
        <ServiceHeader
          title="BLAST"
          description="Find."
          quickReferenceGuide={guide}
          tutorial={tutorial}
          instructionalVideo={video}
        />,
      );
      expect(screen.getByText(/^Find\./)).toHaveTextContent(
        "Find.For more information, please see the Quick Reference Guide, Tutorial, and Instructional Video.",
      );
    });

    it("opens each link in a new tab without an opener, styled as a link with its icon", () => {
      render(
        <ServiceHeader
          title="BLAST"
          description="Find."
          quickReferenceGuide={guide}
          tutorial={tutorial}
          instructionalVideo={video}
        />,
      );
      const links = screen.getAllByRole("link");
      expect(links).toHaveLength(3);
      for (const link of links) {
        expect(link).toHaveAttribute("target", "_blank");
        expect(link).toHaveAttribute("rel", "noopener");
        expect(link).toHaveClass(
          "inline-flex",
          "items-center",
          "text-link",
          "hover:underline",
          "dark:hover:text-foreground",
        );
        expect(link.querySelector("svg")).toBeInTheDocument();
      }
    });
  });

  // The header's old `.service-header a` rule painted every link under it, so
  // the catalog's inline links took their look from it. Now each carries its own.
  // `underline` at rest: the link color is 1.08:1 against the body text, so
  // color alone does not mark a link in running text (WCAG 1.4.1, axe
  // `link-in-text-block`); the old rule's `inline-flex` only made axe skip them.
  it("styles every link in a catalog description as a link", () => {
    for (const entry of Object.values(serviceCatalog)) {
      const { container, unmount } = render(<ServiceHeader {...entry} />);
      for (const link of container.querySelectorAll("a")) {
        expect(link, entry.title).toHaveClass("text-link");
        expect(link, entry.title).toHaveClass("underline");
        expect(link, entry.title).toHaveClass("dark:hover:text-foreground");
        expect(link, entry.title).not.toHaveClass("inline-flex");
      }
      unmount();
    }
  });
});
