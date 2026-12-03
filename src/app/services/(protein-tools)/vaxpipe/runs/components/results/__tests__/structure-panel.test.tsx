import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";

import { readFixture } from "@/lib/vaxpipe/results/__tests__/fixtures";
import type {
  BranchMutationRow,
  ResultsManifest,
} from "@/lib/vaxpipe/results/types";
import { server } from "@/test-helpers/msw-server";
import { createQueryClientWrapper } from "@/test-helpers/react";
import { settleBackgroundWork } from "@/test-helpers/settle";

import type { ResultsSelection } from "../results-selection";
import { readyBranch } from "./results-test-data";

class ResizeObserverStub {
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();
}
vi.stubGlobal("ResizeObserver", ResizeObserverStub);

// The Mol* plugin is mocked as in `structure-source-viewer.test.tsx`; the real
// viewer component and hook run around it.
const mockDispose = vi.fn();
const mockPlugin = {
  dispose: mockDispose,
  canvas3d: { handleResize: vi.fn(), setProps: vi.fn() },
  builders: {
    data: {
      rawData: vi.fn(({ data }: { data: unknown }) => Promise.resolve(data)),
    },
    structure: {
      parseTrajectory: vi.fn(() => Promise.resolve("trajectory")),
      hierarchy: { applyPreset: vi.fn(() => Promise.resolve()) },
    },
  },
};

vi.mock("molstar/lib/mol-plugin-ui", () => ({
  createPluginUI: vi.fn(() => Promise.resolve(mockPlugin)),
}));
vi.mock("molstar/lib/mol-plugin-ui/react18", () => ({ renderReact18: vi.fn() }));
vi.mock("molstar/lib/mol-plugin-ui/spec", () => ({
  DefaultPluginUISpec: vi.fn(() => ({})),
}));
vi.mock("molstar/lib/mol-plugin/config", () => ({
  PluginConfig: { Viewport: {} },
}));
vi.mock("molstar/lib/mol-plugin-ui/skin/light.scss", () => ({}));
vi.mock(
  "@/components/workspace/file-viewer/viewers/theme-background",
  () => ({ readThemeBackground: () => undefined }),
);
vi.mock("@/components/workspace/file-viewer/viewers/molstar-residues", () => ({
  applyResidueMarkers: vi.fn(() => Promise.resolve()),
  clearResidueMarkers: vi.fn(() => Promise.resolve()),
}));
// The real mapper, watched: it parses the whole PDB text on every call.
vi.mock("@/lib/vaxpipe/results/residues", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/vaxpipe/results/residues")>();
  return {
    ...actual,
    mapMutationsToResidues: vi.fn(actual.mapMutationsToResidues),
  };
});

import {
  applyResidueMarkers,
  clearResidueMarkers,
} from "@/components/workspace/file-viewer/viewers/molstar-residues";
import { createPluginUI } from "molstar/lib/mol-plugin-ui";

import { mapMutationsToResidues } from "@/lib/vaxpipe/results/residues";

import { StructurePanel, type StructurePanelProps } from "../structure-panel";

const pdbPath = "/e2e@bvbrc/home/Vaxpipe/sample-a/3ft7.pdb";
const outputStructure: NonNullable<ResultsManifest["structure"]> = {
  path: pdbPath,
  source: "output",
};

const esm = readyBranch("esm");
const pmpnn = readyBranch("pmpnn");

/** Serves 3ft7 to the viewer's download and to the text read, counting the text reads. */
function serveStructure(preview: () => Response = () => new HttpResponse(readFixture("3ft7.pdb"))) {
  const counter = { previews: 0 };
  server.use(
    http.get("/api/workspace/view/*", () => new HttpResponse(readFixture("3ft7.pdb"))),
    http.get("/api/workspace/preview/*", () => {
      counter.previews += 1;
      return preview();
    }),
  );
  return counter;
}

function props(overrides: Partial<StructurePanelProps> = {}): StructurePanelProps {
  return {
    structure: outputStructure,
    chain: "A",
    branch: "esm",
    rows: esm.rows,
    selected: null,
    ...overrides,
  };
}

function renderPanel(overrides: Partial<StructurePanelProps> = {}) {
  const wrapper = createQueryClientWrapper();
  const view = render(<StructurePanel {...props(overrides)} />, { wrapper });
  return {
    ...view,
    rerenderPanel: (next: Partial<StructurePanelProps>) => {
      view.rerender(<StructurePanel {...props(next)} />);
    },
    user: userEvent.setup(),
  };
}

const markedList = (branch = "ESM") =>
  screen.getByRole("list", { name: `Marked residues, ${branch}` });

function listedEntries(branch = "ESM"): string[] {
  return within(markedList(branch))
    .getAllByRole("listitem")
    .map((item) => item.textContent);
}

/** The (chain, PDB residue number, insertion code) targets of a 3ft7 chain A position. */
function target(position: number) {
  // Chain A of 3ft7 starts at residue 8 and has no gaps or insertion codes.
  return { chain: "A", resSeq: position + 7, insCode: "" };
}

function rowAt(rank: number): BranchMutationRow {
  const row = esm.rows.find((candidate) => candidate.rank === rank);
  if (row === undefined) throw new Error(`no ESM row of rank ${String(rank)}`);
  return row;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("StructurePanel", () => {
  it("says there is no structure, and reads nothing, when the manifest has none", async () => {
    const counter = serveStructure();
    renderPanel({ structure: null });

    expect(screen.getByText("No structure file available")).toBeInTheDocument();
    await settleBackgroundWork();
    expect(counter.previews).toBe(0);
    expect(createPluginUI).not.toHaveBeenCalled();
    expect(screen.queryByTestId("molstar-container")).not.toBeInTheDocument();
  });

  it("names where the structure came from", async () => {
    serveStructure();
    const { rerenderPanel } = renderPanel();

    expect(
      screen.getByText("Pipeline output (relaxed): 3ft7.pdb"),
    ).toBeInTheDocument();
    rerenderPanel({ structure: { path: pdbPath, source: "input" } });
    expect(screen.getByText("Input structure: 3ft7.pdb")).toBeInTheDocument();
    await screen.findByRole("list", { name: "Marked residues, ESM" });
  });

  it("lists the top 8 substitutions by PDB residue number and marks them once the viewer is ready", async () => {
    serveStructure();
    renderPanel();

    expect(
      await screen.findByText(
        "Marking the top 8 substitutions of ESM on chain A; every wild-type residue matched.",
      ),
    ).toBeInTheDocument();
    const top = esm.rows.slice(0, 8);
    // Position 2 of chain A is residue 9: the sequence index is not the residue number.
    expect(listedEntries()).toContain("N2K → residue 9");
    expect(listedEntries()).toEqual(
      top.map((row) => `${row.label} → residue ${String(row.position + 7)}`),
    );

    await waitFor(() => {
      expect(applyResidueMarkers).toHaveBeenCalledTimes(1);
    });
    expect(applyResidueMarkers).toHaveBeenCalledWith(
      mockPlugin,
      top.map((row) => target(row.position)),
      undefined,
    );
  });

  it("marks again once per branch or selection change, and not on a render that changes neither", async () => {
    serveStructure();
    const { rerenderPanel } = renderPanel();
    await waitFor(() => {
      expect(applyResidueMarkers).toHaveBeenCalledTimes(1);
    });

    // Equal props, new objects: nothing to mark again.
    rerenderPanel({ rows: [...esm.rows] });
    await settleBackgroundWork();
    expect(applyResidueMarkers).toHaveBeenCalledTimes(1);

    const picked: ResultsSelection = { branch: "esm", rank: rowAt(3).rank };
    rerenderPanel({ selected: picked });
    await waitFor(() => {
      expect(applyResidueMarkers).toHaveBeenCalledTimes(2);
    });
    expect(vi.mocked(applyResidueMarkers).mock.lastCall?.[2]).toEqual(
      target(rowAt(3).position),
    );
    expect(listedEntries()).toContain(
      `${rowAt(3).label} → residue ${String(rowAt(3).position + 7)} (selected)`,
    );

    rerenderPanel({ branch: "pmpnn", rows: pmpnn.rows, selected: null });
    await waitFor(() => {
      expect(applyResidueMarkers).toHaveBeenCalledTimes(3);
    });
    expect(vi.mocked(applyResidueMarkers).mock.lastCall).toEqual([
      mockPlugin,
      pmpnn.rows.slice(0, 8).map((row) => target(row.position)),
      undefined,
    ]);
    expect(listedEntries("ProteinMPNN")).toContain("N2S → residue 9");
    await settleBackgroundWork();
    expect(applyResidueMarkers).toHaveBeenCalledTimes(3);
  });

  it("ignores a pick from another branch", async () => {
    serveStructure();
    renderPanel({ selected: { branch: "pmpnn", rank: 1 } });

    await waitFor(() => {
      expect(applyResidueMarkers).toHaveBeenCalledTimes(1);
    });
    expect(vi.mocked(applyResidueMarkers).mock.lastCall?.[2]).toBeUndefined();
  });

  it("focuses a pick below the top 8 and lists it apart", async () => {
    serveStructure();
    const below = rowAt(10);
    renderPanel({ selected: { branch: "esm", rank: below.rank } });

    await waitFor(() => {
      expect(applyResidueMarkers).toHaveBeenCalledTimes(1);
    });
    expect(vi.mocked(applyResidueMarkers).mock.lastCall?.[2]).toEqual(
      target(below.position),
    );
    expect(listedEntries()).toContain(
      `${below.label} → residue ${String(below.position + 7)} (selected, outside the top 8)`,
    );
  });

  it("releases the plugin on unmount without queuing a clear on the plugin the viewer is disposing", async () => {
    serveStructure();
    const { unmount } = renderPanel();
    await waitFor(() => {
      expect(applyResidueMarkers).toHaveBeenCalledTimes(1);
    });
    vi.mocked(clearResidueMarkers).mockClear();

    unmount();
    await settleBackgroundWork();

    // Disposing the plugin takes its marker component and selection with it; a
    // clear queued behind that would only run on a disposed plugin.
    expect(mockDispose).toHaveBeenCalledTimes(1);
    expect(clearResidueMarkers).not.toHaveBeenCalled();
  });

  it("marks nothing and says why when a wild type does not match the chain", async () => {
    serveStructure();
    const rows = esm.rows.map((row) =>
      row.position === 2 ? { ...row, wildType: "W" } : row,
    );
    renderPanel({ rows });

    expect(
      await screen.findByText("The ESM substitutions are not marked"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/residue 2 of chain A is ASN, expected TRP/),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByText("Initializing structure…")).not.toBeInTheDocument();
    });
    await settleBackgroundWork();
    expect(applyResidueMarkers).not.toHaveBeenCalled();
    expect(
      screen.queryByRole("list", { name: "Marked residues, ESM" }),
    ).not.toBeInTheDocument();
  });

  it("lists two substitutions at one position as one entry", async () => {
    serveStructure();
    const [first, second, ...rest] = esm.rows;
    const rows = [
      first,
      { ...second, label: "N2S", position: 2, wildType: "N", mutant: "S" },
      ...rest,
    ];
    renderPanel({ rows });

    await screen.findByRole("list", { name: "Marked residues, ESM" });
    expect(listedEntries()[0]).toBe("N2K/N2S → residue 9");
    expect(listedEntries()).toHaveLength(7);
    expect(
      screen.getByText(
        "Marking the top 8 substitutions of ESM on chain A; every wild-type residue matched.",
      ),
    ).toBeInTheDocument();
  });

  it("keeps the residue list when Mol* cannot start, and offers the viewer's Retry", async () => {
    serveStructure();
    vi.mocked(createPluginUI).mockRejectedValueOnce(
      new Error("WebGL not supported"),
    );
    renderPanel();

    expect(await screen.findByText("WebGL not supported")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
    expect(listedEntries()).toContain("N2K → residue 9");
    expect(applyResidueMarkers).not.toHaveBeenCalled();
  });

  it("shows why the structure text could not be read, with a Retry, and keeps the viewer", async () => {
    let fail = true;
    const counter = serveStructure(() =>
      fail
        ? HttpResponse.json(
            { error: "The BV-BRC workspace service did not respond", code: "upstream" },
            { status: 504 },
          )
        : new HttpResponse(readFixture("3ft7.pdb")),
    );
    const { user } = renderPanel();

    expect(
      await screen.findByText("Could not read 3ft7.pdb to mark the substitutions"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/The BV-BRC workspace service did not respond/),
    ).toBeInTheDocument();
    expect(screen.getByTestId("molstar-container")).toBeInTheDocument();

    fail = false;
    const reads = counter.previews;
    await user.click(screen.getByRole("button", { name: /Retry/ }));
    await screen.findByRole("list", { name: "Marked residues, ESM" });
    expect(counter.previews).toBe(reads + 1);
  });
});

/** ESM rows where rank 10 proposes N2S at the residue rank 1 proposes N2K at. */
function rowsWithSharedResidue(): BranchMutationRow[] {
  return esm.rows.map((row) =>
    row.rank === 10
      ? { ...row, label: "N2S", position: 2, wildType: "N", mutant: "S" }
      : row,
  );
}

const topEntries = (rows: readonly BranchMutationRow[]) =>
  rows
    .slice(0, 8)
    .map((row) => `${row.label} → residue ${String(row.position + 7)}`);

describe("StructurePanel marker errors", () => {
  it("does not bring a marker error back when the same request is made again", async () => {
    serveStructure();
    const { rerenderPanel } = renderPanel();
    await waitFor(() => {
      expect(applyResidueMarkers).toHaveBeenCalledTimes(1);
    });
    const picked: ResultsSelection = { branch: "esm", rank: rowAt(3).rank };

    vi.mocked(applyResidueMarkers).mockRejectedValueOnce(
      new Error("Mol* could not add the component"),
    );
    rerenderPanel({ selected: picked });
    expect(
      await screen.findByText(
        "Could not mark the residues in the viewer: Mol* could not add the component",
      ),
    ).toBeInTheDocument();

    // Unpick: another request, no message.
    rerenderPanel({ selected: null });
    await waitFor(() => {
      expect(applyResidueMarkers).toHaveBeenCalledTimes(3);
    });
    expect(screen.queryByText(/Could not mark the residues/)).not.toBeInTheDocument();

    // Pick it again, with the viewer slow to answer and then succeeding: the
    // request is the one that failed, but the failure is not its answer.
    let finish: () => void = () => undefined;
    vi.mocked(applyResidueMarkers).mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    rerenderPanel({ selected: picked });
    await waitFor(() => {
      expect(applyResidueMarkers).toHaveBeenCalledTimes(4);
    });
    expect(screen.queryByText(/Could not mark the residues/)).not.toBeInTheDocument();
    finish();
    await settleBackgroundWork();
    expect(screen.queryByText(/Could not mark the residues/)).not.toBeInTheDocument();
  });

  it("still shows a failure of the request that is current", async () => {
    serveStructure();
    const { rerenderPanel } = renderPanel();
    await waitFor(() => {
      expect(applyResidueMarkers).toHaveBeenCalledTimes(1);
    });

    vi.mocked(applyResidueMarkers).mockRejectedValueOnce(new Error("first"));
    rerenderPanel({ selected: { branch: "esm", rank: rowAt(2).rank } });
    expect(
      await screen.findByText("Could not mark the residues in the viewer: first"),
    ).toBeInTheDocument();

    vi.mocked(applyResidueMarkers).mockRejectedValueOnce(new Error("second"));
    rerenderPanel({ selected: { branch: "esm", rank: rowAt(4).rank } });
    expect(
      await screen.findByText("Could not mark the residues in the viewer: second"),
    ).toBeInTheDocument();
    expect(screen.queryByText(/viewer: first/)).not.toBeInTheDocument();
  });
});

describe("StructurePanel picks", () => {
  it("reads the structure for the top rows once, and again only for a pick below them", async () => {
    serveStructure();
    const { rerenderPanel } = renderPanel();
    await screen.findByRole("list", { name: "Marked residues, ESM" });
    const mapped = vi.mocked(mapMutationsToResidues);
    expect(mapped).toHaveBeenCalledTimes(1);
    mapped.mockClear();

    for (const rank of [1, 2, 3, 8]) {
      rerenderPanel({ selected: { branch: "esm", rank } });
      await waitFor(() => {
        expect(
          screen.getByText(/→ residue \d+ \(selected\)$/),
        ).toBeInTheDocument();
      });
    }
    rerenderPanel({ selected: null });
    await settleBackgroundWork();
    expect(mapped).not.toHaveBeenCalled();

    // Below the top 8 it is mapped on its own, once, however often it renders.
    const below = rowAt(10);
    rerenderPanel({ selected: { branch: "esm", rank: below.rank } });
    await screen.findByText(/\(selected, outside the top 8\)/);
    rerenderPanel({ selected: { branch: "esm", rank: below.rank } });
    await settleBackgroundWork();
    expect(mapped).toHaveBeenCalledTimes(1);
    expect(mapped).toHaveBeenCalledWith(
      expect.stringContaining("ATOM"),
      "A",
      [below],
    );
  });

  it("names the substitution that was picked below the top 8, not the top row at the same residue", async () => {
    serveStructure();
    const rows = rowsWithSharedResidue();
    renderPanel({ rows, selected: { branch: "esm", rank: 10 } });

    await screen.findByRole("list", { name: "Marked residues, ESM" });
    expect(listedEntries()).toEqual([
      ...topEntries(rows),
      "N2S → residue 9 (selected, outside the top 8)",
    ]);
    await waitFor(() => {
      expect(applyResidueMarkers).toHaveBeenCalledTimes(1);
    });
    expect(vi.mocked(applyResidueMarkers).mock.lastCall?.[2]).toEqual(target(2));
  });

  it("marks only the top row as selected when that is the one picked, beside a lower row at the same residue", async () => {
    serveStructure();
    const rows = rowsWithSharedResidue();
    renderPanel({ rows, selected: { branch: "esm", rank: 1 } });

    await screen.findByRole("list", { name: "Marked residues, ESM" });
    expect(listedEntries()).toEqual([
      "N2K → residue 9 (selected)",
      ...topEntries(rows).slice(1),
    ]);
  });

  it("marks nothing when a substitution below the top 8 does not match its residue, and names it", async () => {
    serveStructure();
    // Every row is checked, not only the drawn ones: a shifted chain could
    // match eight rows by chance.
    const rows = esm.rows.map((row) =>
      row.rank === 10 ? { ...row, wildType: "W" } : row,
    );
    renderPanel({ rows, selected: { branch: "esm", rank: 10 } });

    expect(
      await screen.findByText("The ESM substitutions are not marked"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("N26G: residue 26 of chain A is ASN, expected TRP"),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("list", { name: "Marked residues, ESM" }),
    ).not.toBeInTheDocument();
    await settleBackgroundWork();
    expect(applyResidueMarkers).not.toHaveBeenCalled();
  });

  it("says how many substitutions could not be checked instead of claiming every wild type matched", async () => {
    serveStructure();
    const rows = esm.rows.map((row) =>
      row.rank === 12 ? { ...row, wildType: "" } : row,
    );
    renderPanel({ rows });

    expect(
      await screen.findByText(
        `Marking the top 8 substitutions of ESM on chain A; 1 of ${String(rows.length)} substitutions could not be checked (a non-standard residue in the structure, or no wild type in the table); every other wild-type residue matched.`,
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/every wild-type residue matched/)).toBeNull();
  });
});

describe("StructurePanel viewer lifecycle", () => {
  it("clears the markers of the previous branch when the next one does not match", async () => {
    serveStructure();
    const { rerenderPanel } = renderPanel();
    await waitFor(() => {
      expect(applyResidueMarkers).toHaveBeenCalledTimes(1);
    });
    expect(clearResidueMarkers).not.toHaveBeenCalled();

    const mismatched = pmpnn.rows.map((row) =>
      row.position === 2 ? { ...row, wildType: "W" } : row,
    );
    rerenderPanel({ branch: "pmpnn", rows: mismatched, selected: null });

    expect(
      await screen.findByText("The ProteinMPNN substitutions are not marked"),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(clearResidueMarkers).toHaveBeenCalledWith(mockPlugin);
    });
    expect(clearResidueMarkers).toHaveBeenCalledTimes(1);
    expect(applyResidueMarkers).toHaveBeenCalledTimes(1);
    expect(
      screen.queryByRole("list", { name: "Marked residues, ProteinMPNN" }),
    ).not.toBeInTheDocument();

    // Back to a branch that matches: marked again.
    rerenderPanel({ branch: "esm", rows: esm.rows, selected: null });
    await waitFor(() => {
      expect(applyResidueMarkers).toHaveBeenCalledTimes(2);
    });
    expect(clearResidueMarkers).toHaveBeenCalledTimes(1);
  });

  it("marks the residues on the new plugin the viewer builds when Retry follows a failed start", async () => {
    serveStructure();
    const retried = { ...mockPlugin, dispose: vi.fn() };
    vi.mocked(createPluginUI)
      .mockRejectedValueOnce(new Error("WebGL not supported"))
      .mockResolvedValueOnce(retried as never);
    const { user } = renderPanel();
    await screen.findByText("WebGL not supported");
    await screen.findByRole("list", { name: "Marked residues, ESM" });
    expect(applyResidueMarkers).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Retry" }));

    await waitFor(() => {
      expect(applyResidueMarkers).toHaveBeenCalledTimes(1);
    });
    expect(vi.mocked(applyResidueMarkers).mock.lastCall?.[0]).toBe(retried);
    expect(
      screen.queryByText("WebGL not supported"),
    ).not.toBeInTheDocument();
  });

  it("marks the residues on the new plugin when the structure file changes, and lets the old one go", async () => {
    serveStructure();
    const next = { ...mockPlugin, dispose: vi.fn() };
    const { rerenderPanel } = renderPanel();
    await waitFor(() => {
      expect(applyResidueMarkers).toHaveBeenCalledTimes(1);
    });
    vi.mocked(createPluginUI).mockResolvedValueOnce(next as never);

    rerenderPanel({
      structure: { path: "/e2e@bvbrc/home/Vaxpipe/sample-a/3ft7_relaxed.pdb", source: "output" },
    });

    await waitFor(() => {
      expect(applyResidueMarkers).toHaveBeenCalledTimes(2);
    });
    expect(vi.mocked(applyResidueMarkers).mock.lastCall?.[0]).toBe(next);
    expect(mockDispose).toHaveBeenCalledTimes(1);
  });
});
