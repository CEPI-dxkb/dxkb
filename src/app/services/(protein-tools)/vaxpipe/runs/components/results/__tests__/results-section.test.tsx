import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";

import { buildFolderHref } from "@/components/navbars/workspace-nav-utils";
import { getProxyUrl } from "@/components/workspace/file-viewer/file-viewer-registry";
import {
  fixtureName,
  readFixture,
} from "@/lib/vaxpipe/results/__tests__/fixtures";
import type { VaxpipeRunSummary } from "@/lib/vaxpipe/gowe-types";
import { server } from "@/test-helpers/msw-server";
import { createQueryClientWrapper } from "@/test-helpers/react";
import { settleBackgroundWork } from "@/test-helpers/settle";

import { deliveredSnapshot, runError } from "../../__tests__/run-test-data";
import { ResultsSection } from "../results-section";
import {
  branchFiles,
  failure,
  fixtureNamesOf,
  manifestOf,
  outputFolder,
  resultFile,
  resultsUrl,
  serveManifest,
  serveResultFiles,
} from "./results-test-data";

const folderHref = buildFolderHref(outputFolder);

function renderSection(
  run: VaxpipeRunSummary = deliveredSnapshot().run,
  refreshing = false,
) {
  const onRefresh = vi.fn();
  const view = render(
    <ResultsSection run={run} onRefresh={onRefresh} refreshing={refreshing} />,
    { wrapper: createQueryClientWrapper() },
  );
  return { ...view, onRefresh, user: userEvent.setup() };
}

const minutesAgo = (minutes: number) =>
  new Date(Date.now() - minutes * 60_000).toISOString();

afterEach(() => {
  vi.useRealTimers();
});

describe("ResultsSection — before the results are ready", () => {
  it("renders nothing for a run that is still going", async () => {
    const manifests = serveManifest();
    const { container } = renderSection(
      deliveredSnapshot({
        state: "RUNNING",
        normalizedState: "RUNNING",
        completedAt: null,
        outputState: null,
      }).run,
    );

    await settleBackgroundWork();
    expect(container).toBeEmptyDOMElement();
    expect(manifests.calls).toBe(0);
  });

  it("says the results are uploading while GoWe copies them, and reads nothing yet", async () => {
    const manifests = serveManifest();
    renderSection(
      deliveredSnapshot({
        outputState: "uploading",
        completedAt: minutesAgo(1),
      }).run,
    );

    expect(
      await screen.findByText(
        "Run finished — uploading results to your workspace…",
      ),
    ).toBeInTheDocument();
    await settleBackgroundWork();
    expect(manifests.calls).toBe(0);
  });

  it("claims no upload for a run that reports no delivery state, and reads nothing yet", async () => {
    const manifests = serveManifest();
    renderSection(
      deliveredSnapshot({ outputState: null, completedAt: minutesAgo(1) }).run,
    );

    const status = await screen.findByRole("status");
    expect(status).toHaveTextContent(
      "Run finished — results may still be arriving in your workspace…",
    );
    expect(screen.queryByText(/uploading/i)).toBeNull();
    await settleBackgroundWork();
    expect(manifests.calls).toBe(0);
  });

  it("warns that the upload is slow, offers Refresh and the output folder, and reads nothing", async () => {
    const manifests = serveManifest();
    const { onRefresh, user } = renderSection(
      deliveredSnapshot({
        outputState: "uploading",
        completedAt: minutesAgo(20),
      }).run,
    );

    expect(
      await screen.findByText(
        "Results are taking longer than expected to upload",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Open output folder" }),
    ).toHaveAttribute("href", folderHref);
    await user.click(screen.getByRole("button", { name: "Refresh" }));
    expect(onRefresh).toHaveBeenCalledTimes(1);
    expect(manifests.calls).toBe(0);
  });

  it("moves from uploading to slow as the clock passes the delivery window", async () => {
    vi.useFakeTimers({
      toFake: ["Date", "setInterval", "clearInterval"],
      shouldAdvanceTime: true,
    });
    vi.setSystemTime(new Date("2026-12-02T10:08:00Z"));
    serveManifest();
    renderSection(
      deliveredSnapshot({
        outputState: "uploading",
        completedAt: "2026-12-02T10:07:00Z",
      }).run,
    );
    expect(
      await screen.findByText(
        "Run finished — uploading results to your workspace…",
      ),
    ).toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(15 * 60_000);
    });

    expect(
      await screen.findByText(
        "Results are taking longer than expected to upload",
      ),
    ).toBeInTheDocument();
  });

  it("stops its own ticker once the delivery window has ended, so nothing keeps firing on a page that no longer updates", async () => {
    vi.useFakeTimers({
      toFake: ["Date", "setInterval", "clearInterval"],
      shouldAdvanceTime: true,
    });
    vi.setSystemTime(new Date("2026-12-02T10:08:00Z"));
    serveManifest();
    renderSection(
      deliveredSnapshot({
        outputState: "uploading",
        completedAt: "2026-12-02T10:00:00Z",
      }).run,
    );
    expect(
      await screen.findByText(
        "Run finished — uploading results to your workspace…",
      ),
    ).toBeInTheDocument();
    expect(vi.getTimerCount()).toBe(1);

    // The window ends at 10:15; the first tick after it shows the slow state and stops.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(8 * 60_000);
    });

    expect(
      await screen.findByText(
        "Results are taking longer than expected to upload",
      ),
    ).toBeInTheDocument();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("starts no ticker for a run whose delivery window is already over", async () => {
    vi.useFakeTimers({
      toFake: ["Date", "setInterval", "clearInterval"],
      shouldAdvanceTime: true,
    });
    vi.setSystemTime(new Date("2026-12-02T10:30:00Z"));
    serveManifest();
    renderSection(
      deliveredSnapshot({
        outputState: "uploading",
        completedAt: "2026-12-02T10:00:00Z",
      }).run,
    );

    expect(
      await screen.findByText(
        "Results are taking longer than expected to upload",
      ),
    ).toBeInTheDocument();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("shows GoWe's own failure text for a failed delivery, and no results", async () => {
    const manifests = serveManifest();
    renderSection(
      deliveredSnapshot({
        state: "FAILED",
        normalizedState: "FAILED",
        outputState: "upload_failed",
        error: runError({
          code: "OUTPUT_STAGING_FAILED",
          message: "ws upload failed: 507 insufficient storage",
        }),
      }).run,
    );

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Results could not be delivered");
    expect(
      within(alert).getByText("ws upload failed: 507 insufficient storage"),
    ).toBeInTheDocument();
    expect(alert).toHaveTextContent(
      "The workflow itself may have finished; some files may be in the output folder",
    );
    expect(
      within(alert).getByRole("link", { name: "Open output folder" }),
    ).toHaveAttribute("href", folderHref);
    expect(screen.queryByRole("table")).toBeNull();
    await settleBackgroundWork();
    expect(manifests.calls).toBe(0);
  });
});

describe("ResultsSection — reading the manifest", () => {
  it("shows a loading state while the manifest is read", async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    serveResultFiles();
    server.use(
      http.get(resultsUrl, async () => {
        await gate;
        return HttpResponse.json(manifestOf());
      }),
    );
    renderSection();

    expect(screen.getByText("Loading the results…")).toBeInTheDocument();
    expect(screen.queryByRole("table")).toBeNull();

    release();
    expect(
      await screen.findByRole("table", { name: "Consensus substitutions" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Loading the results…")).toBeNull();
  });

  it("shows the real error with a Retry when the manifest cannot be read, and recovers", async () => {
    let healthy = false;
    serveResultFiles();
    const manifests = serveManifest(() =>
      healthy
        ? HttpResponse.json(manifestOf())
        : failure(504, "GoWe did not respond within 30 s."),
    );
    const { user } = renderSection();

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("GoWe did not respond within 30 s.");
    expect(manifests.calls).toBe(1);

    healthy = true;
    await user.click(within(alert).getByRole("button", { name: "Retry" }));

    expect(
      await screen.findByRole("table", { name: "Consensus substitutions" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("GoWe did not respond within 30 s.")).toBeNull();
    expect(manifests.calls).toBe(2);
  });

  it("lists GoWe's reasons when it reported no usable result files, apart from a fetch error", async () => {
    const files = serveResultFiles();
    const manifest = manifestOf(["esm"], {
      problems: [
        "The submission reports no `outputs` at all.",
        "Required output `frequency_csvs` is null or absent.",
      ],
    });
    const manifests = serveManifest(manifest);
    const { user } = renderSection();

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      "Completed, but GoWe reported no usable result files",
    );
    const reasons = within(alert).getAllByRole("listitem");
    expect(reasons.map((item) => item.textContent)).toEqual(manifest.problems);
    expect(
      within(alert).getByRole("link", { name: "Open output folder" }),
    ).toHaveAttribute("href", folderHref);
    expect(screen.queryByText(/Could not read/)).toBeNull();
    expect(files.size).toBe(0);

    await user.click(within(alert).getByRole("button", { name: "Refresh" }));
    await waitFor(() => {
      expect(manifests.calls).toBe(2);
    });
  });
});

describe("ResultsSection — a refresh that fails", () => {
  it("keeps GoWe's reasons on screen and adds why the refresh failed", async () => {
    let healthy = true;
    serveResultFiles();
    serveManifest(() =>
      healthy
        ? HttpResponse.json(
            manifestOf(["esm"], { problems: ["`outputs` is present but empty."] }),
          )
        : failure(502, "GoWe answered 502 for the submission"),
    );
    const { user } = renderSection();
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("`outputs` is present but empty.");

    healthy = false;
    await user.click(within(alert).getByRole("button", { name: "Refresh" }));

    expect(
      await screen.findByText(
        "Could not refresh: GoWe answered 502 for the submission",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("`outputs` is present but empty.")).toBeInTheDocument();
  });
});

describe("ResultsSection — the results", () => {
  it("shows the banner, the consensus table and the cards, reading all six files once", async () => {
    const files = serveResultFiles();
    serveManifest();
    renderSection();

    expect(
      await screen.findByText(
        "37 distinct substitutions proposed across 2 design branches for sample sample-a",
      ),
    ).toBeInTheDocument();
    const table = screen.getByRole("table", { name: "Consensus substitutions" });
    const rows = within(table)
      .getAllByRole("row")
      .filter((row) => within(row).queryAllByRole("columnheader").length === 0);
    expect(rows).toHaveLength(20);
    const first = within(rows[0]).getAllByRole("cell");
    expect(first[0]).toHaveTextContent("M19K");
    expect(first[1]).toHaveTextContent("19");
    expect(
      within(first[2])
        .getAllByText(/#/)
        .map((badge) => badge.textContent),
    ).toEqual(["esm #13", "pmpnn #9"]);
    expect(first[3]).toHaveTextContent("95");
    expect(first[4]).toHaveTextContent("0.35");
    expect(screen.getByText("Showing the top 20 of 37")).toBeInTheDocument();

    expect([...files.keys()].sort()).toEqual(fixtureNamesOf(["esm", "pmpnn"]).sort());
    expect([...files.values()]).toEqual([1, 1, 1, 1, 1, 1]);
  });

  it("orders the table by the number of branches, then the summed count", async () => {
    serveResultFiles();
    serveManifest();
    renderSection();

    const table = await screen.findByRole("table", {
      name: "Consensus substitutions",
    });
    const labels = within(table)
      .getAllByRole("row")
      .slice(1, 7)
      .map((row) => within(row).getAllByRole("cell")[0].textContent);
    expect(labels.map((label) => label.split(/\s/)[0])).toEqual([
      "M19K",
      "N43K",
      "C33V",
      "N2K",
      "G3K",
      "I4K",
    ]);
  });

  it("colors a negative best median with the success token and a visible minus sign", async () => {
    serveResultFiles();
    serveManifest();
    renderSection();

    const table = await screen.findByRole("table", {
      name: "Consensus substitutions",
    });
    const row = within(table)
      .getAllByRole("row")
      .find((candidate) => within(candidate).queryByText("C33V"));
    const cell = within(row ?? table).getAllByRole("cell")[4];
    expect(within(cell).getByText("−1.80")).toHaveClass("text-success");
  });

  it("shows the run facts, and the downloads with an output-folder link", async () => {
    serveResultFiles();
    serveManifest();
    renderSection();

    await screen.findByRole("table", { name: "Consensus substitutions" });
    const facts = screen.getByRole("heading", { name: "Run facts" });
    expect(facts).toBeInTheDocument();
    expect(screen.getByText("Design branches").nextElementSibling).toHaveTextContent(
      "ESM, ProteinMPNN",
    );
    expect(screen.getByRole("link", { name: "Output folder" })).toHaveAttribute(
      "href",
      folderHref,
    );
    const frequency = screen.getByRole("link", { name: "ESM frequency" });
    expect(frequency).toHaveAttribute(
      "href",
      getProxyUrl(`${outputFolder}/${fixtureName("esm", "frequency")}`),
    );
    expect(frequency).toHaveAttribute("download", fixtureName("esm", "frequency"));
  });

  it("has no selected mutation until the branch card selects one", async () => {
    serveResultFiles();
    serveManifest();
    renderSection();

    await screen.findByRole("table", { name: "Consensus substitutions" });
    expect(screen.queryByRole("group", { name: "Selected mutation" })).toBeNull();
  });

  it("shows a skeleton while every branch is still being read, then the results", async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    serveManifest();
    server.use(
      http.get("/api/workspace/preview/*", async ({ request }) => {
        await gate;
        const basename = decodeURIComponent(
          new URL(request.url).pathname.split("/").pop() ?? "",
        );
        return new HttpResponse(readFixture(basename));
      }),
    );
    renderSection();

    expect(await screen.findByText("Loading the results…")).toBeInTheDocument();
    expect(screen.queryByRole("table")).toBeNull();

    release();
    expect(
      await screen.findByRole("table", { name: "Consensus substitutions" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Loading the results…")).toBeNull();
  });
});

describe("ResultsSection — a branch that fails alone", () => {
  const esmSamples = fixtureName("esm", "samples");

  it("shows that branch's real error with a Retry while the other branch's rows still render, and Retry recovers", async () => {
    let healthy = false;
    const files = serveResultFiles({
      override: (basename) =>
        basename === esmSamples && !healthy
          ? failure(500, "samples store is down")
          : null,
    });
    serveManifest();
    const { user } = renderSection();

    const alert = await screen.findByText("Could not read the ESM results");
    const panel = alert.closest("[role='alert']") as HTMLElement;
    expect(panel).toHaveTextContent(`${esmSamples}: samples store is down`);

    // Only ProteinMPNN's 20 rows feed the table.
    expect(
      screen.getByText(
        "20 distinct substitutions proposed across 1 design branch for sample sample-a",
      ),
    ).toBeInTheDocument();
    const table = screen.getByRole("table", { name: "Consensus substitutions" });
    expect(within(table).queryByText("N2K")).toBeNull();
    expect(within(table).getByText("M19K")).toBeInTheDocument();

    healthy = true;
    await user.click(within(panel).getByRole("button", { name: "Retry" }));

    expect(
      await screen.findByText(
        "37 distinct substitutions proposed across 2 design branches for sample sample-a",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText("Could not read the ESM results")).toBeNull();
    expect(files.get(esmSamples)).toBe(2);
  });

  it("puts focus on the Results heading when a Retry succeeds, since the button it was on is gone", async () => {
    let healthy = false;
    serveResultFiles({
      override: (basename) =>
        basename === esmSamples && !healthy
          ? failure(500, "samples store is down")
          : null,
    });
    serveManifest();
    const { user } = renderSection();
    const panel = (
      await screen.findByText("Could not read the ESM results")
    ).closest("[role='alert']") as HTMLElement;
    const retry = within(panel).getByRole("button", { name: "Retry" });
    retry.focus();
    expect(retry).toHaveFocus();

    healthy = true;
    await user.click(retry);

    await screen.findByText(
      "37 distinct substitutions proposed across 2 design branches for sample sample-a",
    );
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Results" })).toHaveFocus();
    });
  });

  it("keeps focus on the very same Results heading when the retry puts every branch back to loading and the skeleton stands in for the section", async () => {
    let healthy = false;
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    serveManifest();
    server.use(
      http.get("/api/workspace/preview/*", async ({ request }) => {
        const basename = decodeURIComponent(
          new URL(request.url).pathname.split("/").pop() ?? "",
        );
        if (basename.endsWith("_energy_delta_samples.csv")) {
          if (!healthy) return failure(500, "samples store is down");
          await gate;
        }
        return new HttpResponse(readFixture(basename));
      }),
    );
    const { user } = renderSection();
    const heading = await screen.findByRole("heading", { name: "Results" });
    const panel = (
      await screen.findByText("Could not read the ESM results")
    ).closest("[role='alert']") as HTMLElement;

    healthy = true;
    await user.click(within(panel).getByRole("button", { name: "Retry" }));

    // Both branches retry, so nothing but the skeleton is on screen.
    expect(await screen.findByText("Loading the results…")).toBeInTheDocument();
    expect(screen.queryByText(/^Reading the/)).toBeNull();
    expect(screen.getByRole("heading", { name: "Results" })).toBe(heading);
    expect(heading).toHaveFocus();

    release();
    await screen.findByText(
      "37 distinct substitutions proposed across 2 design branches for sample sample-a",
    );
    expect(screen.getByRole("heading", { name: "Results" })).toBe(heading);
    expect(heading).toHaveFocus();
  });

  it("puts focus on the Results heading when a Retry fails again, so it is not left on the removed button", async () => {
    let attempts = 0;
    serveResultFiles({
      override: (basename) => {
        if (basename !== esmSamples) return null;
        attempts += 1;
        return failure(500, `samples store is down (${String(attempts)})`);
      },
    });
    serveManifest();
    const { user } = renderSection();
    const first = (
      await screen.findByText("Could not read the ESM results")
    ).closest("[role='alert']") as HTMLElement;
    expect(first).toHaveTextContent("samples store is down (1)");

    await user.click(within(first).getByRole("button", { name: "Retry" }));

    expect(
      await screen.findByText(
        new RegExp(`${esmSamples}: samples store is down \\(2\\)`),
      ),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Results" })).toHaveFocus();
    });
  });

  it("leaves focus where the viewer put it when they moved it while the retry ran", async () => {
    let attempts = 0;
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    serveManifest();
    server.use(
      http.get("/api/workspace/preview/*", async ({ request }) => {
        const basename = decodeURIComponent(
          new URL(request.url).pathname.split("/").pop() ?? "",
        );
        if (basename === esmSamples) {
          attempts += 1;
          if (attempts === 1) return failure(500, "samples store is down");
          await gate;
        }
        return new HttpResponse(readFixture(basename));
      }),
    );
    const { user } = renderSection();
    const panel = (
      await screen.findByText("Could not read the ESM results")
    ).closest("[role='alert']") as HTMLElement;
    await user.click(within(panel).getByRole("button", { name: "Retry" }));
    expect(
      await screen.findByText("Reading the ESM results…"),
    ).toBeInTheDocument();

    // ProteinMPNN's rows are already showing: the viewer moves on to its tab.
    const tab = screen.getByRole("tab", { name: "ProteinMPNN" });
    act(() => {
      tab.focus();
    });
    release();
    await screen.findByText(
      "37 distinct substitutions proposed across 2 design branches for sample sample-a",
    );
    await settleBackgroundWork();

    expect(tab).toHaveFocus();
    expect(screen.getByRole("heading", { name: "Results" })).not.toHaveFocus();
  });

  it("warns that a branch's output is malformed, with the parser's reason", async () => {
    const bad = "Position,WildType\n2,N\n";
    serveResultFiles({
      override: (basename) =>
        basename === fixtureName("esm", "frequency")
          ? new HttpResponse(bad)
          : null,
    });
    const manifest = manifestOf(["esm", "pmpnn"]);
    manifest.branches[0] = {
      ...branchFiles("esm"),
      frequency: resultFile("esm", "frequency", Buffer.byteLength(bad)),
    };
    serveManifest(manifest);
    renderSection();

    const note = await screen.findByText(/^ESM output is malformed: /);
    expect(note).toHaveTextContent(
      `${fixtureName("esm", "frequency")} is missing required column`,
    );
    expect(screen.getByRole("table", { name: "Consensus substitutions" })).toBeInTheDocument();
  });

  it("notes a branch the run delivered no file for, and still shows the others", async () => {
    const files = serveResultFiles();
    const manifest = manifestOf(["esm", "pmpnn"]);
    manifest.branches[1] = { ...branchFiles("pmpnn"), energySamples: null };
    serveManifest(manifest);
    renderSection();

    expect(
      await screen.findByText(
        "20 distinct substitutions proposed across 1 design branch for sample sample-a",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText("ProteinMPNN did not deliver its energy samples file."),
    ).toBeInTheDocument();
    expect([...files.keys()].sort()).toEqual(fixtureNamesOf(["esm"]).sort());
  });

  it("says a branch is still being read while the others already show", async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    serveManifest();
    server.use(
      http.get("/api/workspace/preview/*", async ({ request }) => {
        const basename = decodeURIComponent(
          new URL(request.url).pathname.split("/").pop() ?? "",
        );
        if (basename.includes("_pmpnn_")) await gate;
        return new HttpResponse(readFixture(basename));
      }),
    );
    renderSection();

    expect(
      await screen.findByText(
        "20 distinct substitutions proposed across 1 design branch for sample sample-a",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(
      "Reading the ProteinMPNN results…",
    );

    release();
    expect(
      await screen.findByText(
        "37 distinct substitutions proposed across 2 design branches for sample sample-a",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Reading the/)).toBeNull();
  });

  it("shows no consensus table, but still the downloads, when no branch produced results", async () => {
    serveResultFiles();
    const manifest = manifestOf(["esm"]);
    manifest.branches[0] = {
      branch: "esm",
      frequency: null,
      energySummary: null,
      energySamples: null,
    };
    serveManifest(manifest);
    renderSection();

    expect(
      await screen.findByText("ESM did not deliver its frequency, energy summary and energy samples files."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.queryByText(/distinct substitution/)).toBeNull();
    expect(screen.getByRole("link", { name: "Output folder" })).toBeInTheDocument();
  });
});
