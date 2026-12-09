import { act, render, screen, waitFor } from "@testing-library/react";
import type { MSAViewerProps } from "react-msaview";

import { useAppliedTheme } from "@/components/genome-browser/use-applied-theme";

import type { MsaControls } from "../msa-controls";
import MsaPanel from "../msa-panel";

const fake = vi.hoisted(() => {
  function createModel() {
    return {
      setAvailableHeight: vi.fn(),
      setTracksShown: vi.fn(),
      zoomIn: vi.fn(),
      zoomOut: vi.fn(),
      fit: vi.fn(),
      setResidueScale: vi.fn(),
      clearSelection: vi.fn(),
      exportSVG: vi.fn(() => Promise.resolve()),
      rowNames: ["a", "b"],
    };
  }
  return {
    createModel,
    models: [] as ReturnType<typeof createModel>[],
    props: [] as MSAViewerProps[],
  };
});

// Stands in for react-msaview: records every render's props and, like the
// real viewer, builds a new model (and calls onModel) per msa/tree text.
vi.mock("react-msaview", async () => {
  const { createElement, useEffect, useRef, useState } = await import("react");
  function FakeModelHost({ onModel }: MSAViewerProps) {
    const [model] = useState(() => {
      const created = fake.createModel();
      fake.models.push(created);
      return created;
    });
    // Like the real viewer: onModel runs once per model, with the latest prop.
    const latestOnModel = useRef(onModel);
    useEffect(() => {
      latestOnModel.current = onModel;
    });
    useEffect(() => {
      latestOnModel.current?.(model as never);
    }, [model]);
    return createElement("div", { "data-testid": "fake-viewer" });
  }
  return {
    MSAViewer(props: MSAViewerProps) {
      fake.props.push(props);
      return createElement(FakeModelHost, {
        key: `${props.msa ?? ""}\n${props.tree ?? ""}`,
        ...props,
      });
    },
    resolveTheme: vi.fn((theme: string) => ({ resolvedTheme: theme })),
  };
});

vi.mock("@/components/genome-browser/use-applied-theme", () => ({
  useAppliedTheme: vi.fn(),
}));

class ResizeObserverStub {
  static instances: ResizeObserverStub[] = [];

  observe = vi.fn();
  disconnect = vi.fn();

  constructor(
    readonly callback: (entries: { contentRect: { height: number } }[]) => void,
  ) {
    ResizeObserverStub.instances.push(this);
  }
}

vi.stubGlobal("ResizeObserver", ResizeObserverStub);

// jsdom lays out nothing, so the test reports the host's height itself.
function resizeHost(height: number) {
  act(() => {
    for (const observer of ResizeObserverStub.instances) {
      observer.callback([{ contentRect: { height } }]);
    }
  });
}

function lastProps(): MSAViewerProps {
  const props = fake.props.at(-1);
  if (!props) throw new Error("MSAViewer never rendered");
  return props;
}

function controlsFrom(
  onReady: ReturnType<typeof vi.fn<(controls: MsaControls) => void>>,
  call = 0,
): MsaControls {
  const args = onReady.mock.calls.at(call);
  if (!args) throw new Error(`onReady was not called ${String(call + 1)} times`);
  return args[0];
}

function lastModel() {
  const model = fake.models.at(-1);
  if (!model) throw new Error("no model was created");
  return model;
}

const fasta = ">a\nMK-L\n>b\nMKVL\n";
const newick = "(a:0.1,b:0.2);";

beforeEach(() => {
  ResizeObserverStub.instances = [];
  fake.models.length = 0;
  fake.props.length = 0;
  vi.mocked(useAppliedTheme).mockReturnValue("dxkb-light");
});

describe("MsaPanel", () => {
  it("renders the viewer only once its host's height is known", () => {
    render(<MsaPanel msa={fasta} tree={newick} nucleotide={false} />);
    const host = screen.getByTestId("msa-panel");

    expect(ResizeObserverStub.instances[0]?.observe).toHaveBeenCalledWith(host);
    expect(screen.queryByTestId("fake-viewer")).toBeNull();

    resizeHost(412.7);

    expect(screen.getByTestId("fake-viewer")).toBeInTheDocument();
    expect(lastProps()).toEqual(
      expect.objectContaining({
        msa: fasta,
        tree: newick,
        height: 412,
        hideHeader: true,
      }),
    );
  });

  it("makes its host a stacking context", () => {
    render(<MsaPanel msa={fasta} nucleotide={false} />);
    // `isolate` keeps react-msaview's z-index 100-1000 layers below the app's
    // z-50 popups; jsdom cannot paint, so the e2e checks the stacking itself.
    expect(screen.getByTestId("msa-panel")).toHaveClass("isolate");
  });

  it("leaves the tree out for an alignment-only view", () => {
    render(<MsaPanel msa={fasta} nucleotide={false} />);
    resizeHost(300);

    expect(lastProps().tree).toBeUndefined();
  });

  it.each([
    [false, "maeditor"],
    [true, "nucleotide"],
  ])("colors a nucleotide=%s alignment with %s", (nucleotide, scheme) => {
    render(<MsaPanel msa={fasta} nucleotide={nucleotide} />);
    resizeHost(300);

    expect(lastProps().residues).toEqual({
      encoding: { fill: { scale: { scheme } } },
    });
  });

  it("follows the applied theme without building a new model", () => {
    vi.mocked(useAppliedTheme).mockReturnValue("dxkb-dark");
    const { rerender } = render(<MsaPanel msa={fasta} nucleotide={false} />);
    resizeHost(300);
    expect(lastProps().theme).toBe("dark");

    vi.mocked(useAppliedTheme).mockReturnValue("dxkb-light");
    rerender(<MsaPanel msa={fasta} nucleotide={false} />);

    expect(lastProps().theme).toBe("light");
    expect(fake.models).toHaveLength(1);
  });

  it("reads a theme it cannot see yet as light", () => {
    vi.mocked(useAppliedTheme).mockReturnValue(undefined);
    render(<MsaPanel msa={fasta} nucleotide={false} />);
    resizeHost(300);

    expect(lastProps().theme).toBe("light");
  });

  it("fits the model to the host's height on creation and after every resize", () => {
    render(<MsaPanel msa={fasta} nucleotide={false} />);
    resizeHost(300);
    const model = lastModel();

    expect(model.setAvailableHeight).toHaveBeenLastCalledWith(300);

    resizeHost(450.9);

    expect(model.setAvailableHeight).toHaveBeenLastCalledWith(450);
    expect(lastProps().height).toBe(450);
    expect(fake.models).toHaveLength(1);
  });

  it("keeps the viewer and its model while the host is hidden for a moment", () => {
    render(<MsaPanel msa={fasta} nucleotide={false} />);
    resizeHost(300);

    resizeHost(0);

    expect(screen.getByTestId("fake-viewer")).toBeInTheDocument();
    expect(lastModel().setAvailableHeight).not.toHaveBeenCalledWith(0);
    expect(fake.models).toHaveLength(1);
  });

  it("shows the position ruler once per model", () => {
    const { rerender } = render(<MsaPanel msa={fasta} nucleotide={false} />);
    resizeHost(300);
    resizeHost(320);

    expect(lastModel().setTracksShown).toHaveBeenCalledTimes(1);
    expect(lastModel().setTracksShown).toHaveBeenCalledWith(
      ["position-ruler"],
      true,
    );

    rerender(<MsaPanel msa=">a\nMK\n" nucleotide={false} />);

    expect(fake.models).toHaveLength(2);
    expect(lastModel().setTracksShown).toHaveBeenCalledWith(
      ["position-ruler"],
      true,
    );
  });

  it("hands onReady controls that drive the model", async () => {
    const onReady = vi.fn<(controls: MsaControls) => void>();
    render(<MsaPanel msa={fasta} nucleotide={false} onReady={onReady} />);
    resizeHost(300);
    const model = lastModel();

    expect(onReady).toHaveBeenCalledTimes(1);
    const controls = controlsFrom(onReady);
    // Ruler setup is the panel's own call; count only the controls' calls.
    model.setTracksShown.mockClear();

    controls.zoomIn();
    controls.zoomOut();
    controls.fit();
    controls.setScheme("clustalx_protein");
    controls.setTrackShown("sequence-logo", true);
    controls.clearSelection();

    expect(model.zoomIn).toHaveBeenCalledTimes(1);
    expect(model.zoomOut).toHaveBeenCalledTimes(1);
    expect(model.fit).toHaveBeenCalledTimes(1);
    expect(model.setResidueScale).toHaveBeenCalledWith({
      scheme: "clustalx_protein",
    });
    expect(model.setTracksShown).toHaveBeenCalledWith(["sequence-logo"], true);
    expect(model.clearSelection).toHaveBeenCalledTimes(1);
    expect(controls.rowNames()).toEqual(["a", "b"]);

    await controls.exportSvg("entire");

    expect(model.exportSVG).toHaveBeenCalledWith({
      theme: { resolvedTheme: "light" },
      exportType: "entire",
      includeMinimap: false,
      includeTracks: true,
    });
  });

  it("exports in the theme applied at export time, not at creation", async () => {
    const onReady = vi.fn<(controls: MsaControls) => void>();
    const { rerender } = render(
      <MsaPanel msa={fasta} nucleotide={false} onReady={onReady} />,
    );
    resizeHost(300);
    const controls = controlsFrom(onReady);

    vi.mocked(useAppliedTheme).mockReturnValue("dxkb-dark");
    rerender(<MsaPanel msa={fasta} nucleotide={false} onReady={onReady} />);
    await controls.exportSvg("viewport");

    expect(lastModel().exportSVG).toHaveBeenCalledWith(
      expect.objectContaining({
        theme: { resolvedTheme: "dark" },
        exportType: "viewport",
      }),
    );
  });

  it("passes the export's failure back to its caller", async () => {
    const onReady = vi.fn<(controls: MsaControls) => void>();
    render(<MsaPanel msa={fasta} nucleotide={false} onReady={onReady} />);
    resizeHost(300);
    lastModel().exportSVG.mockRejectedValueOnce(new Error("canvas lost"));
    const controls = controlsFrom(onReady);

    await expect(controls.exportSvg("entire")).rejects.toThrow("canvas lost");
  });

  it("calls onReady again with the new model's controls after a remount", () => {
    const onReady = vi.fn<(controls: MsaControls) => void>();
    const { rerender } = render(
      <MsaPanel msa={fasta} tree={newick} nucleotide={false} onReady={onReady} />,
    );
    resizeHost(300);

    rerender(
      <MsaPanel
        msa={fasta}
        tree="(b:0.1,a:0.2);"
        nucleotide={false}
        onReady={onReady}
      />,
    );

    expect(onReady).toHaveBeenCalledTimes(2);
    controlsFrom(onReady, 1).zoomIn();
    expect(fake.models[1]?.zoomIn).toHaveBeenCalledTimes(1);
    expect(fake.models[0]?.zoomIn).not.toHaveBeenCalled();
    expect(fake.models[1]?.setAvailableHeight).toHaveBeenLastCalledWith(300);
  });

  it("reports the selected block and its clearing", () => {
    const onSelectionChange = vi.fn();
    render(
      <MsaPanel
        msa={fasta}
        nucleotide={false}
        onSelectionChange={onSelectionChange}
      />,
    );
    resizeHost(300);
    const report = lastProps().onSelectionChange;

    report?.({ start: 2, end: 4, rows: ["b"] });
    report?.({ start: 1, end: 4 });
    report?.(undefined);

    expect(onSelectionChange.mock.calls).toStrictEqual([
      [{ start: 2, end: 4, rows: ["b"] }],
      [{ start: 1, end: 4 }],
      [undefined],
    ]);
  });

  it("gives the alignment surface the application role once the viewer draws it", async () => {
    const { rerender } = render(<MsaPanel msa={fasta} nucleotide={false} />);
    resizeHost(300);

    const surface = document.createElement("div");
    surface.dataset.testid = "msa_canvas";
    surface.setAttribute("aria-label", "Alignment. Arrow keys: Scroll");
    screen.getByTestId("fake-viewer").append(surface);

    await waitFor(() => {
      expect(surface).toHaveAttribute("role", "application");
    });

    // A new alignment remounts the viewer, which draws a new surface.
    rerender(<MsaPanel msa=">a\nMK\n" nucleotide={false} />);
    const next = document.createElement("div");
    next.dataset.testid = "msa_canvas";
    screen.getByTestId("fake-viewer").append(next);

    await waitFor(() => {
      expect(next).toHaveAttribute("role", "application");
    });
  });

  it("stops observing its height when it unmounts", () => {
    const { unmount } = render(<MsaPanel msa={fasta} nucleotide={false} />);

    unmount();

    expect(ResizeObserverStub.instances[0]?.disconnect).toHaveBeenCalledOnce();
  });

  describe("while it waits for the alignment surface", () => {
    // Records what each MutationObserver watches and which ones were
    // disconnected; no surface is drawn here, so none needs to fire.
    const watched = new Map<MutationObserver, Node>();
    const disconnected = new Set<MutationObserver>();

    beforeEach(() => {
      watched.clear();
      disconnected.clear();
      vi.spyOn(MutationObserver.prototype, "observe").mockImplementation(
        function (this: MutationObserver, target: Node) {
          watched.set(this, target);
        },
      );
      vi.spyOn(MutationObserver.prototype, "disconnect").mockImplementation(
        function (this: MutationObserver) {
          disconnected.add(this);
        },
      );
    });

    afterEach(() => {
      vi.restoreAllMocks();
    });

    function hostObservers() {
      const host = screen.getByTestId("msa-panel");
      return [...watched]
        .filter(([, target]) => target === host)
        .map(([observer]) => observer);
    }

    it("stops watching when the panel unmounts", () => {
      const { unmount } = render(<MsaPanel msa={fasta} nucleotide={false} />);
      resizeHost(300);
      const [observer] = hostObservers();
      expect(observer).toBeDefined();
      expect(disconnected.has(observer)).toBe(false);

      unmount();

      expect(disconnected.has(observer)).toBe(true);
    });

    it("swaps its watcher when a new alignment arrives before the surface did", () => {
      const { rerender } = render(<MsaPanel msa={fasta} nucleotide={false} />);
      resizeHost(300);
      const [first] = hostObservers();

      rerender(<MsaPanel msa=">a\nMK\n" nucleotide={false} />);

      const observers = hostObservers();
      expect(observers).toHaveLength(2);
      expect(disconnected.has(first)).toBe(true);
      expect(disconnected.has(observers[1])).toBe(false);
    });
  });
});
