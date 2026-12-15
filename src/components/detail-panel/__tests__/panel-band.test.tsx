import Link from "next/link";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { PanelBand, PanelChip } from "../panel-band";
import { PanelBandPlaceholder } from "../panel-band-placeholder";
import { PanelLoadError } from "../panel-load-error";
import { InfoPanel } from "../info-panel";

/** The chip (the `Badge`) that holds a text: the text itself sits in a truncating span inside it. */
function chip(text: HTMLElement): Element | null {
  return text.closest('[data-slot="badge"]');
}

it("band holds identity and status only", () => {
  render(
    <PanelBand
      tone="info"
      emblem={<span />}
      kicker="Linear peptide · IEDB"
      title={<Link href="/epitope/1">1</Link>}
    />,
  );
  expect(screen.getByRole("link", { name: "1" })).toBeInTheDocument();
  expect(screen.getByText("Linear peptide · IEDB")).toBeInTheDocument();
  expect(screen.getByTestId("panel-band")).toHaveAttribute("data-tone", "info");
});

// The panel's title is the page's second heading level: the tables beside it have no heading of
// their own, so an h3 after the page's h1 skipped a level (axe "heading-order").
it("gives the title heading a script-only focus target, at the second heading level", () => {
  render(<PanelBand tone="neutral" emblem={<span />} kicker="Genome" title="E. coli" />);
  const heading = screen.getByRole("heading", { level: 2, name: "E. coli" });
  expect(heading).toHaveAttribute("tabindex", "-1");
  heading.focus();
  expect(heading).toHaveFocus();
});

it("a chip is neutral unless given a tone", () => {
  render(
    <>
      <PanelChip>Good</PanelChip>
      <PanelChip tone="warning">Positive-Low</PanelChip>
    </>,
  );
  expect(chip(screen.getByText("Good"))).toHaveAttribute(
    "data-tone",
    "neutral",
  );
  expect(chip(screen.getByText("Positive-Low"))).toHaveAttribute(
    "data-tone",
    "warning",
  );
});

it("the band takes its tone from the record (genome status) and shows the value first", () => {
  render(
    <InfoPanel
      selectedIds={["genome-1"]}
      activeTab="genome"
      selectedRow={{
        genome_name: "E. coli",
        genome_status: "Complete",
        genome_quality: "Good",
      }}
    />,
  );
  const band = screen.getByTestId("panel-band");
  expect(band).toHaveAttribute("data-tone", "success");
  expect(chip(within(band).getByText("Complete"))).toHaveAttribute(
    "data-tone",
    "success",
  );
  expect(
    within(band).getByRole("heading", { name: "E. coli" }),
  ).toBeInTheDocument();
  expect(within(band).getByText("Genome")).toBeInTheDocument();
  // The driving value comes first; other status-like values follow, neutral.
  const chips = within(band)
    .getAllByText(/^(Complete|Good)$/)
    .map((text) => [text.textContent, chip(text)?.getAttribute("data-tone")]);
  expect(chips).toEqual([
    ["Complete", "success"],
    ["Good", "neutral"],
  ]);
});

it("the band is neutral, with no chip, when the driving value is missing", () => {
  render(
    <InfoPanel
      selectedIds={["genome-1"]}
      activeTab="genome"
      selectedRow={{ genome_name: "E. coli" }}
    />,
  );
  const band = screen.getByTestId("panel-band");
  expect(band).toHaveAttribute("data-tone", "neutral");
  expect(band.querySelector('[data-slot="badge"]')).toBeNull();
});

it("the band keeps an unlisted value as a neutral chip", () => {
  render(
    <InfoPanel
      selectedIds={["genome-1"]}
      activeTab="genome"
      selectedRow={{ genome_name: "E. coli", genome_status: "Partial" }}
    />,
  );
  const band = screen.getByTestId("panel-band");
  expect(band).toHaveAttribute("data-tone", "neutral");
  expect(chip(within(band).getByText("Partial"))).toHaveAttribute(
    "data-tone",
    "neutral",
  );
});

it("cuts a long value inside the band and keeps it whole in the chip's title", () => {
  const interpretation =
    "Result equals absorbance (S) of test result divided by absorbance (N) of negative control (S/N)";
  render(
    <InfoPanel
      selectedIds={["serology-1"]}
      activeTab="serology"
      selectedRow={{
        sample_identifier: "S-1",
        test_interpretation: interpretation,
      }}
    />,
  );
  const band = screen.getByTestId("panel-band");
  expect(within(band).getByText("Serology")).toBeInTheDocument();
  const text = within(band).getByText(interpretation);
  expect(text).toHaveClass("truncate", "min-w-0");
  expect(chip(text)).toHaveClass("max-w-full");
  expect(chip(text)).toHaveAttribute("title", interpretation);
  expect(chip(text)).toHaveAttribute("data-tone", "neutral");
});

it("marks the band's heading for the shell's heading focus", () => {
  render(
    <InfoPanel
      selectedIds={["genome-1"]}
      activeTab="genome"
      selectedRow={{ genome_name: "E. coli" }}
    />,
  );
  const heading = screen.getByRole("heading", { name: "E. coli" });
  expect(heading).toHaveAttribute("data-panel-heading");
  expect(heading).toHaveAttribute("tabindex", "-1");
});

it("marks a record still loading busy, so a heading focus Enter asked for waits for it", () => {
  render(<InfoPanel selectedIds={["genome-1"]} activeTab="genome" isLoading />);
  expect(screen.getByText("Loading...")).toHaveAttribute("aria-busy", "true");
});

describe("PanelBandPlaceholder", () => {
  it("holds a band's place while busy, named for a screen reader, with no heading to focus", () => {
    render(<PanelBandPlaceholder label="Loading job details" chips />);

    const placeholder = screen.getByTestId("panel-band-placeholder");
    expect(placeholder).toHaveAttribute("aria-busy", "true");
    expect(placeholder).toHaveTextContent("Loading job details");
    expect(screen.queryByRole("heading")).toBeNull();
  });

  it("draws the chips row only for a record whose band has chips", () => {
    const { unmount } = render(
      <PanelBandPlaceholder label="Loading job details" chips />,
    );
    // The emblem, the kicker and the title, then one chip.
    expect(
      screen.getByTestId("panel-band-placeholder").querySelectorAll('[data-slot="skeleton"]'),
    ).toHaveLength(4);
    unmount();

    render(<PanelBandPlaceholder label="Loading item details" />);
    expect(
      screen.getByTestId("panel-band-placeholder").querySelectorAll('[data-slot="skeleton"]'),
    ).toHaveLength(3);
  });
});

describe("PanelLoadError", () => {
  it("says what did not load with the original message condensed, and Retry asks again", () => {
    const onRetry = vi.fn();
    render(
      <PanelLoadError
        title="Job details could not be loaded"
        error={new Error(`Failed to load chunk ${"7".repeat(400)}`)}
        fallback="The details panel did not load."
        retrying={false}
        onRetry={onRetry}
      />,
    );

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Job details could not be loaded");
    expect(alert).toHaveTextContent("Failed to load chunk 777");
    expect(alert.textContent).toContain("…");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it("falls back to its own message for an error with none, and shows a Retry in flight", () => {
    render(
      <PanelLoadError
        title="Item details could not be loaded"
        error={undefined}
        fallback="The details panel did not load."
        retrying
        onRetry={vi.fn()}
      />,
    );

    expect(screen.getByRole("alert")).toHaveTextContent(
      "The details panel did not load.",
    );
    expect(screen.getByRole("button", { name: "Retrying…" })).toBeDisabled();
  });
});
