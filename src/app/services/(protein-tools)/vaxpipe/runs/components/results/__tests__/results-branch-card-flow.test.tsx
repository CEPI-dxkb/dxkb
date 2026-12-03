import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { fixtureName } from "@/lib/vaxpipe/results/__tests__/fixtures";
import { createQueryClientWrapper } from "@/test-helpers/react";

import { deliveredSnapshot } from "../../__tests__/run-test-data";
import { ResultsSection } from "../results-section";
import {
  failure,
  serveManifest,
  serveResultFiles,
} from "./results-test-data";

function renderSection() {
  render(
    <ResultsSection
      run={deliveredSnapshot().run}
      stage="ready"
      onRefresh={vi.fn()}
      refreshing={false}
    />,
    { wrapper: createQueryClientWrapper() },
  );
  return userEvent.setup();
}

const selectedFacts = () =>
  screen.queryByRole("group", { name: "Selected mutation" });

async function findEsmTable() {
  return screen.findByRole("table", { name: "Top mutations, ESM" });
}

async function findEsmChart() {
  return screen.findByRole("group", { name: "Mutation frequency, ESM" });
}

describe("ResultsSection — the branch card", () => {
  it("shows a tab per branch, ESM first, under the consensus table and above the run facts", async () => {
    serveResultFiles();
    serveManifest();
    renderSection();

    await findEsmTable();
    expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual([
      "ESM",
      "ProteinMPNN",
    ]);
    const consensus = screen.getByRole("table", { name: "Consensus substitutions" });
    const branch = screen.getByRole("table", { name: "Top mutations, ESM" });
    const facts = screen.getByRole("heading", { name: "Run facts" });
    expect(
      consensus.compareDocumentPosition(branch) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      branch.compareDocumentPosition(facts) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("shows the picked row in Run facts, and the table row, and the bar", async () => {
    serveResultFiles();
    serveManifest();
    const user = renderSection();
    const table = await findEsmTable();
    expect(selectedFacts()).toBeNull();

    await user.click(within(table).getByRole("button", { name: "N2K" }));

    expect(within(table).getByRole("button", { name: "N2K" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    const facts = screen.getByRole("group", { name: "Selected mutation" });
    expect(within(facts).getByText("Mutation").nextElementSibling).toHaveTextContent(
      "N2K",
    );
    expect(within(facts).getByText("Branch").nextElementSibling).toHaveTextContent(
      "ESM",
    );
    expect(within(facts).getByText("Count").nextElementSibling).toHaveTextContent(
      "50",
    );
    expect(
      within(facts).getByText("Median ΔREU").nextElementSibling,
    ).toHaveTextContent("11.63");
    expect(within(facts).getByText("SD ΔREU").nextElementSibling).toHaveTextContent(
      "1.81",
    );
    expect(within(facts).getByText("n").nextElementSibling).toHaveTextContent("20");
    const chart = await findEsmChart();
    expect(
      within(chart).getByRole("graphics-symbol", { name: /^Rank 1,/ }),
    ).toHaveAttribute("stroke", "var(--foreground)");
  });

  it("follows a bar click into Run facts and the table, even for a mutation below the table's cut-off", async () => {
    serveResultFiles();
    serveManifest();
    const user = renderSection();
    const table = await findEsmTable();
    const chart = await findEsmChart();

    await user.click(within(chart).getByRole("graphics-symbol", { name: /^Rank 3,/ }));

    expect(
      within(selectedFacts() ?? chart).getByText("Mutation").nextElementSibling,
    ).toHaveTextContent("I4K");
    expect(within(table).getByRole("button", { name: "I4K" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    await user.click(within(chart).getByRole("graphics-symbol", { name: /^Rank 14,/ }));

    const facts = selectedFacts();
    expect(
      within(facts ?? chart).getByText("Mutation").nextElementSibling,
    ).toHaveTextContent("C33V");
    expect(
      within(facts ?? chart).getByText("Median ΔREU").nextElementSibling,
    ).toHaveTextContent("−1.35");
    expect(within(table).getByRole("button", { name: "I4K" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  it("follows a box click into Run facts and the bar, even for a mutation below the table's cut-off", async () => {
    serveResultFiles();
    serveManifest();
    const user = renderSection();
    await findEsmTable();
    const plot = await screen.findByRole("group", {
      name: "ΔREU distribution by mutation, ESM",
    });

    await user.click(within(plot).getByRole("graphics-symbol", { name: /^Rank 14,/ }));

    const facts = selectedFacts();
    expect(
      within(facts ?? plot).getByText("Mutation").nextElementSibling,
    ).toHaveTextContent("C33V");
    expect(
      within(facts ?? plot).getByText("Median ΔREU").nextElementSibling,
    ).toHaveTextContent("−1.35");
    expect(
      within(await findEsmChart()).getByRole("graphics-symbol", {
        name: /^Rank 14,/,
      }),
    ).toHaveAttribute("stroke", "var(--foreground)");
  });

  it("picks a mutation from the keyboard through its bar", async () => {
    serveResultFiles();
    serveManifest();
    const user = renderSection();
    const chart = await findEsmChart();

    within(chart).getByRole("graphics-symbol", { name: /^Rank 5,/ }).focus();
    await user.keyboard("{Enter}");

    expect(
      within(selectedFacts() ?? chart).getByText("Mutation").nextElementSibling,
    ).toHaveTextContent("Y9R");
  });

  it("clears the pick, and Run facts, when the branch tab changes, and shows the other branch's rows", async () => {
    serveResultFiles();
    serveManifest();
    const user = renderSection();
    const table = await findEsmTable();
    await user.click(within(table).getByRole("button", { name: "N2K" }));
    expect(selectedFacts()).not.toBeNull();

    await user.click(screen.getByRole("tab", { name: "ProteinMPNN" }));

    expect(selectedFacts()).toBeNull();
    const next = await screen.findByRole("table", {
      name: "Top mutations, ProteinMPNN",
    });
    expect(within(next).getByRole("button", { name: "N2S" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect(screen.queryByRole("table", { name: "Top mutations, ESM" })).toBeNull();

    await user.click(within(next).getByRole("button", { name: "M19K" }));
    const facts = screen.getByRole("group", { name: "Selected mutation" });
    expect(within(facts).getByText("Branch").nextElementSibling).toHaveTextContent(
      "ProteinMPNN",
    );
    expect(
      within(facts).getByText("Median ΔREU").nextElementSibling,
    ).toHaveTextContent("0.35");
  });

  it("keeps a failed branch's alert and Retry and tabs only the branch that has rows, then adds the tab on recovery", async () => {
    let healthy = false;
    serveResultFiles({
      override: (basename) =>
        basename === fixtureName("esm", "samples") && !healthy
          ? failure(500, "samples store is down")
          : null,
    });
    serveManifest();
    const user = renderSection();

    const panel = (await screen.findByText("Could not read the ESM results")).closest(
      "[role='alert']",
    ) as HTMLElement;
    expect(panel).toHaveTextContent("samples store is down");
    expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual([
      "ProteinMPNN",
    ]);
    expect(
      screen.getByRole("table", { name: "Top mutations, ProteinMPNN" }),
    ).toBeInTheDocument();

    healthy = true;
    await user.click(within(panel).getByRole("button", { name: "Retry" }));

    expect(await screen.findByRole("tab", { name: "ESM" })).toBeInTheDocument();
    expect(screen.queryByText("Could not read the ESM results")).toBeNull();
    expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual([
      "ESM",
      "ProteinMPNN",
    ]);
    // The viewer was on ProteinMPNN: a tab appearing in front does not move them.
    expect(
      screen.getByRole("table", { name: "Top mutations, ProteinMPNN" }),
    ).toBeInTheDocument();
  });
});
