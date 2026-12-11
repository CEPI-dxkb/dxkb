import { render } from "@testing-library/react";
import { Suspense, type ComponentProps } from "react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({
  default: ({
    prefetch,
    children,
    ...props
  }: ComponentProps<"a"> & { prefetch?: boolean }) => (
    <a data-prefetch={String(prefetch)} {...props}>
      {children}
    </a>
  ),
}));

import type { StatisticCounts } from "@/lib/services/statistics";
import type { QuickAccessKey } from "@/lib/services/quick-access-statistics";

vi.mock("@public/icons/protein.svg", () => ({ default: () => null }));
vi.mock("@public/icons/sequence.svg", () => ({ default: () => null }));
vi.mock("@public/icons/genome.svg", () => ({ default: () => null }));
vi.mock("@public/icons/pipeline.svg", () => ({ default: () => null }));

vi.mock("@/lib/services/quick-access-statistics", async () => {
  const actual = await vi.importActual<
    typeof import("@/lib/services/quick-access-statistics")
  >("@/lib/services/quick-access-statistics");
  return { ...actual, getQuickAccessStatistics: vi.fn() };
});

import { getQuickAccessStatistics } from "@/lib/services/quick-access-statistics";
import QuickViralLinks from "@/components/quick-links/quick-viral";
import QuickViralSkeleton from "@/components/quick-links/quick-viral-skeleton";

const mockedGetQuickAccessStatistics = vi.mocked(getQuickAccessStatistics);

function allNumeric(): StatisticCounts<QuickAccessKey> {
  return {
    completeGenomes: 10304885,
    partialGenomes: 4454982,
    referenceGenomes: 24911,
    experimentalStructures: 17243,
    predictedStructures: 29863,
    epitopes: 229258,
  };
}

function allNull(): StatisticCounts<QuickAccessKey> {
  return {
    completeGenomes: null,
    partialGenomes: null,
    referenceGenomes: null,
    experimentalStructures: null,
    predictedStructures: null,
    epitopes: null,
  };
}

async function renderServer(node: Promise<React.ReactElement>) {
  const resolved = await node;
  return render(<Suspense fallback={null}>{resolved}</Suspense>);
}

describe("QuickViralLinks", () => {
  it("shows each live count with a thousands separator beside a label that says what it counts", async () => {
    mockedGetQuickAccessStatistics.mockResolvedValueOnce({
      counts: allNumeric(),
      unavailableReason: null,
    });

    const { findByText } = await renderServer(QuickViralLinks());

    for (const text of [
      "10,304,885",
      "4,454,982",
      "24,911",
      "17,243",
      "29,863",
      "229,258",
    ]) {
      expect(await findByText(text)).toBeInTheDocument();
    }
    for (const label of [
      "Complete Genomes",
      "Partial Genomes",
      "Reference & Representative Genomes",
      "Experimental Structures",
      "Predicted Structures",
      "Viral Epitopes",
    ]) {
      expect(await findByText(label)).toBeInTheDocument();
    }
  });

  it("shows an em dash for a count that failed and keeps the others", async () => {
    mockedGetQuickAccessStatistics.mockResolvedValueOnce({
      counts: { ...allNumeric(), epitopes: null },
      unavailableReason: null,
    });

    const { findAllByText, findByText, queryByRole } = await renderServer(
      QuickViralLinks(),
    );

    expect(await findAllByText("—")).toHaveLength(1);
    expect(await findAllByText("Count unavailable")).toHaveLength(1);
    expect(await findByText("10,304,885")).toBeInTheDocument();
    expect(queryByRole("alert")).not.toBeInTheDocument();
  });

  it("hides the dash from assistive tech and gives a failed count a text label even with no alert", async () => {
    mockedGetQuickAccessStatistics.mockResolvedValueOnce({
      counts: { ...allNumeric(), epitopes: null },
      unavailableReason: null,
    });

    const { findByText } = await renderServer(QuickViralLinks());

    expect(await findByText("—")).toHaveAttribute("aria-hidden", "true");
    expect(await findByText("Count unavailable")).toHaveClass("sr-only");
  });

  it("says why when every count failed, with the original reason, and keeps the cards", async () => {
    const reason =
      "The BV-BRC data service is unavailable (HTTP 503 Service Unavailable: Site Maintenance).";
    mockedGetQuickAccessStatistics.mockResolvedValueOnce({
      counts: allNull(),
      unavailableReason: reason,
    });

    const { findByRole, findAllByText, findByText } = await renderServer(
      QuickViralLinks(),
    );

    expect(await findByRole("alert")).toHaveTextContent(
      `Counts temporarily unavailable: ${reason}`,
    );
    expect(await findAllByText("—")).toHaveLength(6);
    expect(await findAllByText("Count unavailable")).toHaveLength(6);
    expect(await findByText("Viral Genomes")).toBeInTheDocument();
  });

  it("says so without a reason when the failure carried no message", async () => {
    mockedGetQuickAccessStatistics.mockResolvedValueOnce({
      counts: allNull(),
      unavailableReason: "",
    });

    const { findByRole } = await renderServer(QuickViralLinks());

    expect(await findByRole("alert")).toHaveTextContent(
      /^Counts temporarily unavailable\.$/,
    );
  });
});

describe("QuickViralLinks card links", () => {
  it.each([
    ["Browse Genomes", "/organisms/viruses?tab=genomes"],
    ["Browse Proteins", "/organisms/viruses?tab=protein-structures"],
    ["Access Tools", "/services"],
  ])("links %s to %s", async (name, href) => {
    mockedGetQuickAccessStatistics.mockResolvedValueOnce({
      counts: allNumeric(),
      unavailableReason: null,
    });

    const { findByRole, queryByRole } = await renderServer(QuickViralLinks());

    const link = await findByRole("link", { name });
    expect(link).toHaveAttribute("href", href);
    expect(link).toHaveAttribute("data-prefetch", "false");
    expect(queryByRole("button", { name })).not.toBeInTheDocument();
  });

  it("keeps its links when the counts fail", async () => {
    mockedGetQuickAccessStatistics.mockResolvedValueOnce({
      counts: allNull(),
      unavailableReason: "Data API did not respond",
    });

    const { findByRole } = await renderServer(QuickViralLinks());

    expect(
      await findByRole("link", { name: "Browse Genomes" }),
    ).toHaveAttribute("href", "/organisms/viruses?tab=genomes");
  });
});

describe("QuickViralSkeleton", () => {
  it("keeps the heading and card titles and swaps each badge for a placeholder", () => {
    const { container, getByText, queryByText } = render(<QuickViralSkeleton />);

    expect(getByText("Quick Access to Viral Data")).toBeInTheDocument();
    expect(getByText("Viral Genomes")).toBeInTheDocument();
    expect(getByText("Complete Genomes")).toBeInTheDocument();
    expect(container.querySelectorAll('[data-slot="skeleton"]')).toHaveLength(6);
    expect(queryByText("—")).not.toBeInTheDocument();
    expect(queryByText("Count unavailable")).not.toBeInTheDocument();
  });
});
