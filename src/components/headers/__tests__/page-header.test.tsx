import { render, screen, within } from "@testing-library/react";
import { noop } from "@/lib/utils";
import {
  PageHeader,
  PageHeaderCrumbs,
  PageHeaderDetails,
} from "../page-header";

describe("PageHeader", () => {
  it("renders one level-1 title and the entity type in the foreground color", () => {
    render(<PageHeader entityType="Genome View" title="Genomes" />);
    expect(
      screen.getByRole("heading", { level: 1, name: "Genomes" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Genome View")).toHaveClass("text-foreground");
  });

  it("sizes the title 20px, then 30px from the sm breakpoint", () => {
    render(<PageHeader entityType="Taxon View" title="Coronaviridae" />);
    const title = screen.getByRole("heading", { level: 1 });
    expect(title).toHaveClass(
      "text-xl",
      "sm:text-3xl",
      "text-page-title",
      "wrap-break-word",
    );
  });

  it("frames the card variant and leaves the plain variant unframed", () => {
    const { rerender } = render(
      <PageHeader entityType="Service" title="BLAST" />,
    );
    expect(document.querySelector("header")).toHaveClass(
      "rounded-lg",
      "border",
      "bg-card",
    );
    rerender(<PageHeader entityType="Service" title="BLAST" variant="plain" />);
    expect(document.querySelector("header")).not.toHaveClass("border");
  });

  it("places meta, info, details, description and actions in their slots", () => {
    render(
      <PageHeader
        entityType="Service"
        title="BLAST"
        meta={<span>(12 Genomes)</span>}
        info={<button type="button">More info</button>}
        details={<span>Genome 83332.12</span>}
        description={<p>Find similar sequences.</p>}
        actions={<button type="button">Download</button>}
      />,
    );
    for (const text of [
      "(12 Genomes)",
      "Genome 83332.12",
      "Find similar sequences.",
    ]) {
      expect(screen.getByText(text)).toBeInTheDocument();
    }
    expect(
      screen.getByRole("button", { name: "More info" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Download" }),
    ).toBeInTheDocument();
  });

  it("puts info and meta in the title row after the h1, and actions outside the title column", () => {
    render(
      <PageHeader
        entityType="Service"
        title="BLAST"
        meta={<span>(12 Genomes)</span>}
        info={<button type="button">More info</button>}
        actions={<button type="button">Download</button>}
      />,
    );
    const title = screen.getByRole("heading", { level: 1 });
    const titleRow = title.parentElement;
    const titleColumn = titleRow?.parentElement;
    const info = screen.getByRole("button", { name: "More info" });
    const meta = screen.getByText("(12 Genomes)");
    const actions = screen.getByRole("button", { name: "Download" });

    for (const node of [info, meta]) {
      expect(titleRow).toContainElement(node);
      expect(
        title.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    }
    expect(titleColumn).not.toContainElement(actions);
    expect(document.querySelector("header")).toContainElement(actions);
  });

  it("wraps the header at every width, giving the title column a 16rem floor beside the actions", () => {
    render(
      <PageHeader
        entityType="Job View"
        title="BLAST job"
        actions={<button type="button">Open folder</button>}
      />,
    );
    const header = document.querySelector("header");
    expect(header).toHaveClass("flex-wrap", "gap-x-4", "gap-y-2");
    expect(header).not.toHaveClass("max-sm:flex-wrap");
    const titleColumn = screen.getByRole("heading", { level: 1 }).parentElement
      ?.parentElement;
    expect(titleColumn).toHaveClass("min-w-0", "grow", "basis-3xs");
    expect(titleColumn).not.toHaveClass("flex-1");
  });

  it("puts the guide icon in the label row, right after the entity type and before the crumbs", () => {
    render(
      <PageHeader
        entityType="Taxon View"
        title="Orthomyxoviridae"
        crumbs={<nav aria-label="Breadcrumb">trail</nav>}
        actions={<button type="button">Open folder</button>}
        help={<a href="https://example.test/guide">User guide</a>}
      />,
    );
    const label = screen.getByText("Taxon View");
    const help = screen.getByRole("link", { name: "User guide" });
    const heading = screen.getByRole("heading", { level: 1 });
    const follows = (a: Element, b: Element) =>
      Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    // The label's row, not the title's: label, guide icon, crumbs, then the title.
    expect(help.closest("div")).toBe(label.parentElement);
    expect(help.closest("div")).not.toBe(heading.parentElement);
    expect(follows(label, help)).toBe(true);
    expect(follows(help, screen.getByRole("navigation"))).toBe(true);
    expect(follows(screen.getByRole("navigation"), heading)).toBe(true);
    // The icon is centred on the label's line and its extra height is taken back.
    expect(help.parentElement).toHaveClass("self-center", "-m-1", "flex");
    // The actions are the card's last item and, when they do not fit beside the title, take their own row under it, left-aligned.
    const actions = screen.getByRole("button", { name: "Open folder" })
      .parentElement as HTMLElement;
    expect(follows(heading, actions)).toBe(true);
    expect(actions).toHaveClass("max-sm:basis-full");
    expect(actions).not.toHaveClass("justify-end");
  });

  it("renders no help slot without a help icon", () => {
    const { container } = render(
      <PageHeader entityType="Genome View" title="Genomes" />,
    );
    expect(container.querySelector("header")?.children).toHaveLength(1);
    expect(container.querySelector("h1")?.nextElementSibling).toBeNull();
    expect(container.querySelector("header p")?.nextElementSibling).toBeNull();
  });

  it("renders no breadcrumb landmark without crumbs", () => {
    render(<PageHeader entityType="Genome View" title="Genomes" />);
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
  });

  it("renders no breadcrumb landmark for an empty crumb trail", () => {
    render(
      <PageHeader
        entityType="Genome View"
        title="Genomes"
        crumbs={<PageHeaderCrumbs items={[]} />}
      />,
    );
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
  });
});

describe("PageHeaderCrumbs", () => {
  it("renders linked ancestors in order inside a Breadcrumb nav", () => {
    render(
      <PageHeader
        entityType="Taxon View"
        title="Coronaviridae"
        crumbs={
          <PageHeaderCrumbs
            items={[
              { label: "Viruses", href: "/taxonomy/10239" },
              { label: "Nidovirales", href: "/taxonomy/76804" },
            ]}
          />
        }
      />,
    );
    const nav = screen.getByRole("navigation", { name: "Breadcrumb" });
    const links = within(nav).getAllByRole("link");
    expect(links.map((link) => link.textContent)).toEqual([
      "Viruses",
      "Nidovirales",
    ]);
    expect(links[1]).toHaveAttribute("href", "/taxonomy/76804");
  });

  it("renders nothing for an empty trail", () => {
    const { container } = render(<PageHeaderCrumbs items={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("PageHeaderDetails", () => {
  it("separates the values with a bar screen readers skip", () => {
    const { container } = render(
      <PageHeaderDetails items={["MERS_RS00005", "orf1ab", "replicase"]} />,
    );
    expect(container).toHaveTextContent("MERS_RS00005|orf1ab|replicase");
    const bars = [...container.querySelectorAll('[aria-hidden="true"]')];
    expect(bars.map((bar) => bar.textContent)).toEqual(["|", "|"]);
  });

  it("repeats a repeated value instead of dropping it", () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(noop);
    const { container } = render(
      <PageHeaderDetails items={["Same", "Same"]} />,
    );
    expect(container).toHaveTextContent("Same|Same");
    expect(screen.getAllByText("Same")).toHaveLength(2);
    // React reports a duplicate key through console.error.
    expect(consoleError).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });

  it("renders nothing for no values", () => {
    const { container } = render(<PageHeaderDetails items={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
