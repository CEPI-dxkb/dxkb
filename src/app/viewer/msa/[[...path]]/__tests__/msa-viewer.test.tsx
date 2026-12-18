import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { delay, http, HttpResponse } from "msw";

import type {
  MsaControls,
  MsaSelectionInfo,
} from "@/components/msa/msa-controls";
import { workspaceFileTextKey } from "@/lib/services/workspace/workspace-query-keys";
import { server } from "@/test-helpers/msw-server";
import { createQueryClientHarness } from "@/test-helpers/react";
import { stubResizableGeometry } from "@/test-helpers/resizable";
import { settleBackgroundWork } from "@/test-helpers/settle";

import { MsaViewer } from "../msa-viewer";

const panel = vi.hoisted(() => ({
  /** What the fake viewer reports drawing: `MsaControls.rowNames()`. */
  rowNames: ["a", "b"] as string[],
  /** Every `MsaControls` the stub has handed to `onReady`, oldest first. */
  reported: [] as {
    zoomIn: ReturnType<typeof vi.fn>;
    exportSvg: ReturnType<typeof vi.fn>;
    clearSelection: ReturnType<typeof vi.fn>;
    rowNames: ReturnType<typeof vi.fn>;
  }[],
  mounts: 0,
}));

// The side panel sits in the real `ResourceWorkspace`, whose resizable group
// needs the layout jsdom lacks.
stubResizableGeometry();

// The real panel loads react-msaview and needs a canvas; the stub shows the
// props the viewer composes and lets a test report "ready" the way the library
// does after each (re)mount, or report a selection the way a Shift + drag does.
vi.mock("@/components/msa/lazy-msa-panel", async () => {
  const { useEffect } = await import("react");
  return {
    LazyMsaPanel: (props: {
      msa: string;
      tree?: string;
      nucleotide: boolean;
      onReady?: (controls: MsaControls) => void;
      onSelectionChange?: (selection: MsaSelectionInfo | undefined) => void;
    }) => {
      useEffect(() => {
        panel.mounts += 1;
      }, []);
      return (
        <div data-testid="msa-panel-stub">
          <span data-testid="stub-msa">{props.msa.length}</span>
          <span data-testid="stub-tree">{props.tree ?? "no tree"}</span>
          <span data-testid="stub-nucleotide">{String(props.nucleotide)}</span>
          <button
            type="button"
            onClick={() => {
              const controls = {
                zoomIn: vi.fn(),
                zoomOut: vi.fn(),
                fit: vi.fn(),
                setScheme: vi.fn(),
                setTrackShown: vi.fn(),
                exportSvg: vi.fn(() => Promise.resolve()),
                clearSelection: vi.fn(),
                rowNames: vi.fn(() => [...panel.rowNames]),
              };
              panel.reported.push(controls);
              props.onReady?.(controls);
            }}
          >
            Report ready
          </button>
          <button
            type="button"
            onClick={() => {
              props.onSelectionChange?.({
                start: 3,
                end: 9,
                rows: ["fig|83332.12.peg.1", "83332.13", "sample_7"],
              });
            }}
          >
            Select some rows
          </button>
          <button
            type="button"
            onClick={() => {
              props.onSelectionChange?.({ start: 1, end: 4 });
            }}
          >
            Select every row
          </button>
          <button
            type="button"
            onClick={() => {
              props.onSelectionChange?.(undefined);
            }}
          >
            Deselect
          </button>
        </div>
      );
    },
  };
});

const encodedPath = ["u%40bvbrc", "home", "run", "x.afa"];
const treeUrlEnd = "/home/run/x_fasttree.nwk";

const proteinAlignment = ">a first\nMKV-\n>b\nMKVL\n";
const dnaAlignment = ">a\nACGT\n>b\nACGA\n";
const newick = "(a:0.1,b:0.2);\n";

type Answer = Response | (() => Response | Promise<Response>);

interface Files {
  alignment?: Answer;
  tree?: Answer;
}

/**
 * Answers the preview route for the alignment and its derived or explicit
 * tree; every pathname asked for is pushed to `requested`.
 */
function serveFiles(files: Files, requested: string[] = []) {
  const calls = { alignment: 0, tree: 0 };
  server.use(
    http.get("/api/workspace/preview/*", ({ request }) => {
      const { pathname } = new URL(request.url);
      requested.push(pathname);
      const kind = /\/home\/run\/x\.(afa|fasta)$/.test(pathname)
        ? "alignment"
        : pathname.endsWith(treeUrlEnd) || pathname.endsWith("/tree.nwk")
          ? "tree"
          : null;
      if (kind === null) {
        return HttpResponse.json({ error: `unexpected ${pathname}` }, { status: 400 });
      }
      calls[kind] += 1;
      const answer = files[kind];
      if (answer === undefined) {
        return HttpResponse.json(
          { error: "Download URL not found for the requested path" },
          { status: 404 },
        );
      }
      return typeof answer === "function" ? answer() : answer.clone();
    }),
  );
  return calls;
}

function text(body: string) {
  return new HttpResponse(body);
}

function renderViewer(props: { path?: string[]; tree?: string } = { path: encodedPath }) {
  const { queryClient, wrapper } = createQueryClientHarness();
  render(<MsaViewer {...props} />, { wrapper });
  return { queryClient };
}

const alignmentFilePath = "/u@bvbrc/home/run/x.afa";
const derivedTreeFilePath = "/u@bvbrc/home/run/x_fasttree.nwk";
const explicitTreeFilePath = "/u@bvbrc/home/run/tree.nwk";

/**
 * Reads `path` again the way a window refocus or an invalidation does, then
 * lets the query client notify the mounted viewer: without that wait an
 * assertion that the viewer is unchanged would pass whatever the code does.
 */
async function refetch(
  queryClient: ReturnType<typeof createQueryClientHarness>["queryClient"],
  path: string,
) {
  await act(async () => {
    await queryClient.refetchQueries({ queryKey: workspaceFileTextKey(path) });
  });
  await settleBackgroundWork();
}

async function reportReady(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole("button", { name: "Report ready" }));
}

beforeEach(() => {
  panel.rowNames = ["a", "b"];
  panel.reported = [];
  panel.mounts = 0;
});

describe("MsaViewer", () => {
  it("shows an empty state, and reads nothing, without a file path", () => {
    renderViewer({ path: [] });

    expect(screen.getByText("No file path provided.")).toBeVisible();
    expect(
      screen.getByRole("heading", { level: 1, name: "MSA Viewer" }),
    ).toBeVisible();
    expect(screen.queryByTestId("msa-panel-stub")).not.toBeInTheDocument();
  });

  describe("a path with a . or .. segment", () => {
    /** Every request the page makes, whether or not a handler answers it. */
    function recordRequests(): string[] {
      const urls: string[] = [];
      const listener = ({ request }: { request: Request }) => {
        urls.push(request.url);
      };
      server.events.on("request:start", listener);
      onTestFinished(() => {
        server.events.removeListener("request:start", listener);
      });
      return urls;
    }

    const dotSegmentMessage =
      'The workspace path is not valid: it contains a "." or ".." segment.';

    it("refuses an alignment path whose encoded slashes decode to .. segments, and reads nothing", async () => {
      const requested = recordRequests();
      // `/viewer/msa/u%40bvbrc/..%2F..%2Fauth%2Fprofile`: without the guard the
      // preview read resolves to a credentialed GET of /api/auth/profile.
      renderViewer({ path: ["u%40bvbrc", "..%2F..%2Fauth%2Fprofile"] });

      const alert = screen.getByRole("alert");
      expect(alert).toHaveTextContent("Invalid workspace path");
      expect(alert).toHaveTextContent(dotSegmentMessage);
      expect(screen.queryByText("No file path provided.")).not.toBeInTheDocument();
      expect(screen.getByRole("heading", { level: 1, name: "MSA Viewer" })).toBeVisible();
      await settleBackgroundWork();
      expect(requested).toEqual([]);
      expect(screen.queryByTestId("msa-panel-stub")).not.toBeInTheDocument();
    });

    it("refuses an explicit ?tree= with .. segments, and reads neither file", async () => {
      const requested = recordRequests();
      renderViewer({ path: encodedPath, tree: "/../../auth/profile" });

      expect(screen.getByRole("alert")).toHaveTextContent(dotSegmentMessage);
      await settleBackgroundWork();
      expect(requested).toEqual([]);
    });
  });

  it("reads the alignment and its derived tree, then draws both", async () => {
    const calls = serveFiles({ alignment: text(proteinAlignment), tree: text(newick) });
    renderViewer();

    expect(await screen.findByTestId("msa-panel-stub")).toBeInTheDocument();
    expect(screen.getByTestId("stub-msa")).toHaveTextContent(
      String(proteinAlignment.length),
    );
    expect(screen.getByTestId("stub-tree")).toHaveTextContent("(a:0.1,b:0.2);");
    expect(screen.getByTestId("stub-nucleotide")).toHaveTextContent("false");
    expect(
      screen.getByText("Protein alignment · 2 sequences × 4 columns"),
    ).toBeVisible();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("x.afa");
    expect(calls).toEqual({ alignment: 1, tree: 1 });
  });

  it("waits for a slow tree, so the viewer mounts once with its final tree rather than drawing the alignment first", async () => {
    serveFiles({
      alignment: text(proteinAlignment),
      tree: async () => {
        await delay(80);
        return text(newick);
      },
    });
    renderViewer();

    await screen.findByTestId("msa-panel-stub");

    expect(screen.getByTestId("stub-tree")).toHaveTextContent("(a:0.1,b:0.2);");
    expect(panel.mounts).toBe(1);
  });

  it("calls a nucleotide alignment DNA and tells the viewer", async () => {
    serveFiles({ alignment: text(dnaAlignment), tree: text(newick) });
    renderViewer();

    expect(await screen.findByText(/^Nucleotide alignment · /)).toBeVisible();
    expect(screen.getByTestId("stub-nucleotide")).toHaveTextContent("true");
  });

  it("reads an explicit ?tree= and never requests the derived sibling", async () => {
    const requested: string[] = [];
    const calls = serveFiles(
      { alignment: text(proteinAlignment), tree: text("(a,b);") },
      requested,
    );
    renderViewer({ path: encodedPath, tree: explicitTreeFilePath });

    expect(await screen.findByTestId("stub-tree")).toHaveTextContent("(a,b);");
    expect(calls.tree).toBe(1);
    const treeRequests = requested.filter((pathname) => /\.nwk$/.test(pathname));
    expect(treeRequests).toHaveLength(1);
    expect(treeRequests[0]).toMatch(/\/home\/run\/tree\.nwk$/);
    expect(requested.some((pathname) => pathname.includes("x_fasttree"))).toBe(
      false,
    );
  });

  it("draws the alignment alone, with no tree request, for a file that is not .afa", async () => {
    const requested: string[] = [];
    server.use(
      http.get("/api/workspace/preview/*", ({ request }) => {
        requested.push(new URL(request.url).pathname);
        return text(proteinAlignment);
      }),
    );
    renderViewer({ path: ["u%40bvbrc", "home", "run", "x.fasta"] });

    expect(await screen.findByTestId("stub-tree")).toHaveTextContent("no tree");
    expect(requested).toHaveLength(1);
    expect(requested[0]).toMatch(/\/x\.fasta$/);
    expect(screen.queryByText(/No tree loaded/)).not.toBeInTheDocument();
  });

  it("shows a skeleton while the alignment loads", () => {
    server.use(http.get("/api/workspace/preview/*", () => new Promise(() => undefined)));
    renderViewer();

    expect(document.querySelector('[data-slot="skeleton"]')).toBeInTheDocument();
    expect(screen.queryByTestId("msa-panel-stub")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("x.afa");
  });

  describe("when the alignment cannot be read", () => {
    it("shows the preview route's own message with Retry and a Download link", async () => {
      serveFiles({});
      renderViewer();

      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent("Alignment could not be loaded");
      expect(within(alert).getByTestId("section-error-message")).toHaveTextContent(
        /^Download URL not found for the requested path$/,
      );
      expect(within(alert).getByRole("button", { name: "Retry" })).toBeVisible();
      const download = screen.getByRole("link", { name: "Download" });
      expect(download.getAttribute("href")).toMatch(/^\/api\/workspace\/view\//);
      expect(download).toHaveAttribute("href", expect.stringContaining("x.afa"));
      expect(screen.queryByTestId("msa-panel-stub")).not.toBeInTheDocument();
    });

    it("reads the file again on Retry and draws it once it answers", async () => {
      const user = userEvent.setup();
      let attempts = 0;
      serveFiles({
        alignment: () => {
          attempts += 1;
          return attempts === 1
            ? HttpResponse.json({ error: "storage hiccup" }, { status: 502 })
            : text(proteinAlignment);
        },
        tree: text(newick),
      });
      renderViewer();

      await user.click(
        await screen.findByRole("button", { name: "Retry" }),
      );

      expect(await screen.findByTestId("msa-panel-stub")).toBeInTheDocument();
      expect(attempts).toBe(2);
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("says the file is over 10 MB and still offers it for download", async () => {
      serveFiles({
        alignment: new HttpResponse(">a\nMKV\n", {
          headers: { "X-Truncated": "true" },
        }),
      });
      renderViewer();

      expect(
        await screen.findByText(
          "x.afa is larger than 10.0 MB and was not loaded in full",
        ),
      ).toBeVisible();
      expect(screen.getByRole("link", { name: "Download" })).toHaveAttribute(
        "href",
        expect.stringMatching(/^\/api\/workspace\/view\/.*x\.afa$/),
      );
    });

    it("explains unaligned FASTA with the parser's own message and offers Download", async () => {
      serveFiles({ alignment: text(">a\nMKVL\n>b\nMK\n"), tree: text(newick) });
      renderViewer();

      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent("Alignment could not be read");
      expect(alert).toHaveTextContent(
        'Sequences are not aligned: "b" has 2 columns but "a" has 4.',
      );
      expect(screen.getByRole("link", { name: "Download" })).toBeVisible();
      expect(screen.queryByTestId("msa-panel-stub")).not.toBeInTheDocument();
    });

    it("condenses a very long parse message instead of filling the page with it", async () => {
      const longId = "x".repeat(400);
      serveFiles({ alignment: text(`>${longId}\nMKVL\n>b\nMK\n`) });
      renderViewer();

      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent("Alignment could not be read");
      const description = alert.querySelector("p")?.textContent ?? "";
      expect(description).toMatch(
        /^Sequences are not aligned: "b" has 2 columns but "x+…$/,
      );
      expect(description.length).toBeLessThanOrEqual(301);
      expect(description).not.toContain(longId);
    });

    it("reports an empty file as empty", async () => {
      serveFiles({ alignment: text("  \n"), tree: text(newick) });
      renderViewer();

      expect(
        await screen.findByText("The alignment file is empty."),
      ).toBeVisible();
    });
  });

  describe("an explicit ?tree= that fails", () => {
    it("shows a destructive alert with the real message and the alignment alone, and Retry reads the tree again", async () => {
      const user = userEvent.setup();
      let attempts = 0;
      serveFiles({
        alignment: text(proteinAlignment),
        tree: () => {
          attempts += 1;
          return attempts === 1
            ? HttpResponse.json(
                { error: "Download URL not found for the requested path" },
                { status: 404 },
              )
            : text("(a,b);");
        },
      });
      renderViewer({ path: encodedPath, tree: "/u@bvbrc/home/run/tree.nwk" });

      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent("Tree could not be loaded");
      expect(alert).toHaveTextContent(
        "Download URL not found for the requested path",
      );
      expect(screen.getByTestId("stub-tree")).toHaveTextContent("no tree");

      await user.click(within(alert).getByRole("button", { name: "Retry" }));

      await waitFor(() => {
        expect(screen.getByTestId("stub-tree")).toHaveTextContent("(a,b);");
      });
      expect(attempts).toBe(2);
      expect(screen.queryByText("Tree could not be loaded")).not.toBeInTheDocument();
    });

    it("offers the tree file for download beside Retry, since a tree over 10 MB fails on every retry", async () => {
      serveFiles({
        alignment: text(proteinAlignment),
        tree: () =>
          HttpResponse.json({ error: "Read failed" }, { status: 500 }),
      });
      renderViewer({ path: encodedPath, tree: explicitTreeFilePath });

      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent("Tree could not be loaded");
      const download = within(alert).getByRole("link", { name: "Download" });
      expect(download).toHaveAttribute(
        "href",
        "/api/workspace/view/u@bvbrc/home/run/tree.nwk",
      );
      expect(download).toHaveAttribute("download");
    });

    it("treats an empty tree file as a failure with its own message", async () => {
      serveFiles({ alignment: text(proteinAlignment), tree: text("\n  ") });
      renderViewer({ path: encodedPath, tree: "/u@bvbrc/home/run/tree.nwk" });

      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent("Tree could not be loaded");
      expect(alert).toHaveTextContent("The tree file is empty.");
      expect(screen.getByTestId("stub-tree")).toHaveTextContent("no tree");
    });
  });

  describe("a derived tree that fails", () => {
    it("adds a muted note with the real message, not an alert, and draws the alignment", async () => {
      serveFiles({ alignment: text(proteinAlignment) });
      renderViewer();

      expect(
        await screen.findByText(
          "No tree loaded (Download URL not found for the requested path). Showing the alignment alone.",
        ),
      ).toBeVisible();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(screen.getByTestId("stub-tree")).toHaveTextContent("no tree");
    });

    it("says so when the derived tree file is empty", async () => {
      serveFiles({ alignment: text(proteinAlignment), tree: text("") });
      renderViewer();

      expect(
        await screen.findByText(
          "No tree loaded (The tree file is empty). Showing the alignment alone.",
        ),
      ).toBeVisible();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(screen.getByTestId("stub-tree")).toHaveTextContent("no tree");
    });
  });

  describe("a background refetch that fails after the file is on screen", () => {
    /** Answers `first` once, then a 502 for every later read of the same file. */
    function failAfterFirstRead(first: string) {
      let reads = 0;
      return {
        answer: () => {
          reads += 1;
          return reads === 1
            ? text(first)
            : HttpResponse.json({ error: "storage hiccup" }, { status: 502 });
        },
        reads: () => reads,
      };
    }

    it("keeps the alignment on screen, with no error frame", async () => {
      const file = failAfterFirstRead(proteinAlignment);
      serveFiles({ alignment: file.answer, tree: text(newick) });
      const { queryClient } = renderViewer();
      await screen.findByTestId("msa-panel-stub");

      await refetch(queryClient, alignmentFilePath);

      // The read did happen and did fail, with the data kept beside the error.
      expect(file.reads()).toBe(2);
      expect(
        queryClient.getQueryState(workspaceFileTextKey(alignmentFilePath))?.error,
      ).toEqual(expect.objectContaining({ message: "storage hiccup" }));
      expect(screen.getByTestId("msa-panel-stub")).toBeInTheDocument();
      expect(
        screen.getByText("Protein alignment · 2 sequences × 4 columns"),
      ).toBeVisible();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(
        screen.queryByText("Alignment could not be loaded"),
      ).not.toBeInTheDocument();
    });

    it("keeps an explicit tree on screen, with no alert", async () => {
      const file = failAfterFirstRead("(a,b);");
      serveFiles({ alignment: text(proteinAlignment), tree: file.answer });
      const { queryClient } = renderViewer({
        path: encodedPath,
        tree: explicitTreeFilePath,
      });
      await waitFor(() => {
        expect(screen.getByTestId("stub-tree")).toHaveTextContent("(a,b);");
      });

      await refetch(queryClient, explicitTreeFilePath);

      expect(file.reads()).toBe(2);
      expect(
        queryClient.getQueryState(workspaceFileTextKey(explicitTreeFilePath))
          ?.error,
      ).toEqual(expect.objectContaining({ message: "storage hiccup" }));
      expect(screen.getByTestId("stub-tree")).toHaveTextContent("(a,b);");
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(
        screen.queryByText("Tree could not be loaded"),
      ).not.toBeInTheDocument();
    });

    it("keeps a derived tree on screen, with no note", async () => {
      const file = failAfterFirstRead("(a,b);");
      serveFiles({ alignment: text(proteinAlignment), tree: file.answer });
      const { queryClient } = renderViewer();
      await waitFor(() => {
        expect(screen.getByTestId("stub-tree")).toHaveTextContent("(a,b);");
      });

      await refetch(queryClient, derivedTreeFilePath);

      expect(file.reads()).toBe(2);
      expect(
        queryClient.getQueryState(workspaceFileTextKey(derivedTreeFilePath))
          ?.error,
      ).toEqual(expect.objectContaining({ message: "storage hiccup" }));
      expect(screen.getByTestId("stub-tree")).toHaveTextContent("(a,b);");
      expect(screen.queryByText(/No tree loaded/)).not.toBeInTheDocument();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });
  });

  describe("tree leaves against alignment ids", () => {
    it("adds no notice when every leaf has its sequence", async () => {
      const user = userEvent.setup();
      serveFiles({ alignment: text(proteinAlignment), tree: text(newick) });
      renderViewer();

      await reportReady(user);

      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(screen.queryByText(/not in the tree/)).not.toBeInTheDocument();
      expect(screen.queryByText(/no sequence/)).not.toBeInTheDocument();
    });

    it("alerts when no leaf matches, naming an example of each, and Show alignment only redraws without the tree", async () => {
      const user = userEvent.setup();
      panel.rowNames = ["x", "y"];
      serveFiles({ alignment: text(proteinAlignment), tree: text(newick) });
      renderViewer();

      await reportReady(user);

      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent("No tree leaf matches a sequence id");
      expect(alert).toHaveTextContent(
        "Leaf names must equal the alignment's sequence ids.",
      );
      expect(alert).toHaveTextContent('the leaf "x"');
      expect(alert).toHaveTextContent('the sequence "a"');
      expect(screen.getByTestId("stub-tree")).toHaveTextContent("(a:0.1,b:0.2);");

      await user.click(
        within(alert).getByRole("button", { name: "Show alignment only" }),
      );

      await waitFor(() => {
        expect(screen.getByTestId("stub-tree")).toHaveTextContent("no tree");
      });
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("notes sequences missing from the tree and leaves with no sequence", async () => {
      const user = userEvent.setup();
      panel.rowNames = ["a", "ghost"];
      serveFiles({ alignment: text(proteinAlignment), tree: text(newick) });
      renderViewer();

      await reportReady(user);

      expect(
        await screen.findByText(
          '1 of 2 sequences are not in the tree and are not shown (for example "b").',
        ),
      ).toBeVisible();
      expect(
        screen.getByText(
          '1 tree leaf has no sequence and is drawn empty (for example "ghost").',
        ),
      ).toBeVisible();
      expect(screen.queryByText("No tree leaf matches a sequence id")).not.toBeInTheDocument();

      await user.click(
        screen.getByRole("button", { name: "Show alignment only" }),
      );

      await waitFor(() => {
        expect(screen.getByTestId("stub-tree")).toHaveTextContent("no tree");
      });
      expect(screen.queryByText(/not in the tree/)).not.toBeInTheDocument();
    });

    it("adds no reconciliation notice when no tree is in use", async () => {
      const user = userEvent.setup();
      // Without a tree the viewer draws the alignment's ids, so a stale
      // mismatch must not surface.
      panel.rowNames = ["x", "y"];
      serveFiles({ alignment: text(proteinAlignment) });
      renderViewer({ path: ["u%40bvbrc", "home", "run", "x.fasta"] });

      await reportReady(user);

      expect(screen.getByTestId("stub-tree")).toHaveTextContent("no tree");
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(screen.queryByText(/not in the tree/)).not.toBeInTheDocument();
      expect(screen.queryByText(/no sequence/)).not.toBeInTheDocument();
    });
  });

  describe("the toolbar", () => {
    it("is disabled until the viewer reports ready, then drives the latest controls only", async () => {
      const user = userEvent.setup();
      serveFiles({ alignment: text(proteinAlignment), tree: text(newick) });
      renderViewer();
      await screen.findByTestId("msa-panel-stub");
      expect(screen.getByRole("button", { name: "Zoom in" })).toBeDisabled();

      await reportReady(user);
      expect(screen.getByRole("button", { name: "Zoom in" })).toBeEnabled();
      await user.click(screen.getByRole("button", { name: "Zoom in" }));
      expect(panel.reported[0].zoomIn).toHaveBeenCalledTimes(1);

      // The viewer remounts and reports a new model: the old controls are dead.
      await reportReady(user);
      await user.click(screen.getByRole("button", { name: "Zoom in" }));

      expect(panel.reported).toHaveLength(2);
      expect(panel.reported[0].zoomIn).toHaveBeenCalledTimes(1);
      expect(panel.reported[1].zoomIn).toHaveBeenCalledTimes(1);
    });

    it("starts over when the viewer reports a new model: the toolbar remounts with its defaults", async () => {
      const user = userEvent.setup();
      serveFiles({ alignment: text(proteinAlignment), tree: text(newick) });
      renderViewer();
      await reportReady(user);
      const scheme = screen.getByRole("combobox", { name: "Color scheme" });
      expect(scheme).toHaveTextContent("MAEditor");
      await user.click(scheme);
      await user.click(await screen.findByRole("option", { name: "Zappo" }));
      await waitFor(() => {
        expect(scheme).toHaveTextContent("Zappo");
      });
      await user.click(screen.getByRole("button", { name: "Ruler" }));
      expect(screen.getByRole("button", { name: "Ruler" })).toHaveAttribute(
        "aria-pressed",
        "false",
      );

      // A new model draws the default scheme and tracks again, so the toolbar
      // must not keep showing the old model's choices.
      await reportReady(user);

      expect(
        screen.getByRole("combobox", { name: "Color scheme" }),
      ).toHaveTextContent("MAEditor");
      expect(screen.getByRole("button", { name: "Ruler" })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
    });

    it("refuses to export the entire alignment when it is too large, but not the current view", async () => {
      const user = userEvent.setup();
      const row = "A".repeat(500);
      const large = Array.from(
        { length: 600 },
        (_, index) => `>s${String(index)}\n${row}\n`,
      ).join("");
      serveFiles({ alignment: text(large) });
      renderViewer({ path: ["u%40bvbrc", "home", "run", "x.fasta"] });
      await reportReady(user);

      await user.click(screen.getByRole("button", { name: "Export SVG" }));
      const menu = await screen.findByRole("menu");

      const entire = within(menu).getByRole("menuitem", {
        name: /^Entire alignment/,
      });
      expect(entire).toHaveAttribute("aria-disabled", "true");
      expect(entire).toHaveTextContent(
        "Too large to export as one SVG (300,000 cells). Export the current view instead.",
      );
      expect(
        within(menu).getByRole("menuitem", { name: "Current view" }),
      ).not.toHaveAttribute("aria-disabled", "true");
    });

    it("exports the entire alignment when it is small", async () => {
      const user = userEvent.setup();
      serveFiles({ alignment: text(proteinAlignment), tree: text(newick) });
      renderViewer();
      await reportReady(user);

      await user.click(screen.getByRole("button", { name: "Export SVG" }));
      const menu = await screen.findByRole("menu");
      const entire = within(menu).getByRole("menuitem", {
        name: "Entire alignment",
      });
      expect(entire).not.toHaveAttribute("aria-disabled", "true");
      await user.click(entire);

      expect(panel.reported[0].exportSvg).toHaveBeenCalledWith("entire");
    });
  });

  describe("the selection panel", () => {
    async function renderWithSelection(user: ReturnType<typeof userEvent.setup>) {
      serveFiles({ alignment: text(proteinAlignment), tree: text(newick) });
      renderViewer();
      await reportReady(user);
      await user.click(screen.getByRole("button", { name: "Select some rows" }));
    }

    it("invites a Shift + drag while nothing is selected, once the panel is opened", async () => {
      const user = userEvent.setup();
      serveFiles({ alignment: text(proteinAlignment), tree: text(newick) });
      renderViewer();
      await reportReady(user);

      expect(screen.queryByText("Selected sequences")).not.toBeInTheDocument();
      await user.click(
        screen.getByRole("button", { name: "Show details panel" }),
      );

      expect(
        screen.getByText("Shift + drag on the alignment to select sequences"),
      ).toBeVisible();
      expect(screen.queryByText("Selected sequences")).not.toBeInTheDocument();
    });

    it("opens with the selected ids, each linked to its genome, when the viewer reports a selection", async () => {
      const user = userEvent.setup();
      await renderWithSelection(user);

      expect(await screen.findByText("Selected sequences")).toBeVisible();
      expect(
        screen.getByRole("heading", { level: 2, name: "3 sequences" }),
      ).toBeVisible();
      expect(screen.getByText("3–9")).toBeVisible();
      expect(
        screen.getByRole("link", { name: "fig|83332.12.peg.1" }),
      ).toHaveAttribute("href", "/genome/83332.12");
      expect(screen.getByRole("link", { name: "83332.13" })).toHaveAttribute(
        "href",
        "/genome/83332.13",
      );
      expect(
        screen.getByRole("link", { name: "Open 2 genomes" }),
      ).toHaveAttribute("href", "/genome?rql=in(genome_id,(83332.12,83332.13))");
      // The panel is beside the viewer, which stays drawn.
      expect(screen.getByTestId("msa-panel-stub")).toBeInTheDocument();
    });

    it("counts a whole-alignment selection against the rows the viewer drew", async () => {
      const user = userEvent.setup();
      panel.rowNames = ["a", "b", "c"];
      serveFiles({ alignment: text(proteinAlignment), tree: text(newick) });
      renderViewer();
      await reportReady(user);

      await user.click(screen.getByRole("button", { name: "Select every row" }));

      expect(
        await screen.findByRole("heading", { level: 2, name: "All 3 sequences" }),
      ).toBeVisible();
      expect(screen.getByText("1–4")).toBeVisible();
    });

    it("counts a whole-alignment selection against the rows drawn when it is made, not when the viewer mounted", async () => {
      const user = userEvent.setup();
      panel.rowNames = ["a", "b", "c"];
      serveFiles({ alignment: text(proteinAlignment), tree: text(newick) });
      renderViewer();
      await reportReady(user);

      // Collapsing a clade changes the drawn rows without a remount.
      panel.rowNames = ["a", "b"];
      await user.click(screen.getByRole("button", { name: "Select every row" }));

      expect(
        await screen.findByRole("heading", { level: 2, name: "All 2 sequences" }),
      ).toBeVisible();
    });

    it("asks the latest model for the drawn rows, not an earlier one", async () => {
      const user = userEvent.setup();
      panel.rowNames = ["a", "b", "c"];
      serveFiles({ alignment: text(proteinAlignment), tree: text(newick) });
      renderViewer();
      await reportReady(user);
      await reportReady(user);
      // The first model is dead; whatever it would answer must not be used.
      panel.reported[0].rowNames.mockImplementation(() => ["stale"]);

      await user.click(screen.getByRole("button", { name: "Select every row" }));

      expect(
        await screen.findByRole("heading", { level: 2, name: "All 3 sequences" }),
      ).toBeVisible();
      expect(panel.reported[1].rowNames).toHaveBeenCalled();
    });

    it("closes when the viewer reports no selection", async () => {
      const user = userEvent.setup();
      await renderWithSelection(user);
      expect(await screen.findByText("Selected sequences")).toBeVisible();

      await user.click(screen.getByRole("button", { name: "Deselect" }));

      await waitFor(() => {
        expect(screen.queryByText("Selected sequences")).not.toBeInTheDocument();
      });
      expect(screen.queryByRole("link", { name: "83332.13" })).not.toBeInTheDocument();
    });

    it("clears the viewer's selection through its latest controls, not an earlier model's", async () => {
      const user = userEvent.setup();
      serveFiles({ alignment: text(proteinAlignment), tree: text(newick) });
      renderViewer();
      await reportReady(user);
      // The viewer remounts: the first model's controls are dead.
      await reportReady(user);
      await user.click(screen.getByRole("button", { name: "Select some rows" }));

      await user.click(
        await screen.findByRole("button", { name: "Clear selection" }),
      );

      expect(panel.reported).toHaveLength(2);
      expect(panel.reported[0].clearSelection).not.toHaveBeenCalled();
      expect(panel.reported[1].clearSelection).toHaveBeenCalledTimes(1);
    });

    it("forgets the selection when the viewer reports a new model", async () => {
      const user = userEvent.setup();
      await renderWithSelection(user);
      expect(await screen.findByText("Selected sequences")).toBeVisible();

      // A remount draws a model with nothing selected.
      await reportReady(user);

      await waitFor(() => {
        expect(screen.queryByText("Selected sequences")).not.toBeInTheDocument();
      });
      expect(screen.queryByRole("link", { name: "83332.13" })).not.toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: "Show details panel" }),
      ).toBeVisible();
    });
  });
});
