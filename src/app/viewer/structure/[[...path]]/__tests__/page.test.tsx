import { render, screen } from "@testing-library/react";
import type { StructureSource } from "@/lib/protein-structure-view/source";
import type { MolstarLayoutSpec } from "@/components/workspace/file-viewer/viewers/use-molstar-plugin";
import StructureViewerPage, { generateMetadata } from "../page";

const viewer = vi.hoisted(() => ({
  source: undefined as StructureSource | undefined,
  layout: undefined as MolstarLayoutSpec | undefined,
  containerClassName: undefined as string | undefined,
  renders: 0,
}));

// The real viewer instantiates Mol*, which needs WebGL; capture the props the
// route composes instead.
vi.mock(
  "@/components/workspace/file-viewer/viewers/structure-source-viewer",
  () => ({
    StructureSourceViewer: (props: {
      source: StructureSource;
      layout: MolstarLayoutSpec;
      containerClassName?: string;
    }) => {
      viewer.source = props.source;
      viewer.layout = props.layout;
      viewer.containerClassName = props.containerClassName;
      viewer.renders += 1;
      return <div data-testid="structure-viewer" />;
    },
  }),
);

beforeEach(() => {
  viewer.source = undefined;
  viewer.layout = undefined;
  viewer.containerClassName = undefined;
  viewer.renders = 0;
});

/**
 * `page.tsx` is an async server component that hands the still-encoded
 * segments to the client viewer: resolve it, then render what it returns.
 */
async function renderPage(path?: string[]) {
  render(await StructureViewerPage({ params: Promise.resolve({ path }) }));
}

describe("/viewer/structure/[[...path]] route composition", () => {
  it.each([
    ["a bare /viewer/structure", undefined],
    ["an empty segment array", []],
  ])("renders the empty state and no viewer for %s", async (_name, path) => {
    await renderPage(path);
    expect(screen.getByText("No file path provided.")).toBeVisible();
    expect(screen.queryByTestId("structure-viewer")).not.toBeInTheDocument();
    expect(viewer.renders).toBe(0);
  });

  it("gives the viewer full Mol* panels, not the workspace preview layout", async () => {
    await renderPage(["alice%40bvbrc", "home", "model.cif"]);
    expect(screen.getByTestId("structure-viewer")).toBeInTheDocument();

    // `regionState: "full"` is the standalone route's reason to exist (the
    // workspace preview passes "hidden"); asserted whole so a third key cannot
    // appear unnoticed.
    expect(viewer.layout).toEqual({ showControls: true, regionState: "full" });
    // `isolate` keeps Mol*'s z-1000+ overlays below the navbar's popups.
    expect(viewer.containerClassName).toBe("isolate size-full");
  });

  it("decodes the per-segment encoding Next gives a page component", async () => {
    // Next hands page components each segment percent-encoded, so a file named
    // "model 1.cif" under "alice@bvbrc" arrives encoded.
    await renderPage(["alice%40bvbrc", "home", "model%201.cif"]);

    // Decoded once, then re-encoded once; forwarding `params` raw would
    // double-encode.
    expect(viewer.source).toEqual({
      url: "/api/workspace/view/alice%40bvbrc/home/model%201.cif",
      format: "mmcif",
      label: "model 1.cif",
      kind: "workspace",
    });
    expect(
      screen.getByRole("heading", { level: 1, name: "model 1.cif" }),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Go back" })).toBeVisible();
  });

  it("keeps a literal %2F in a filename as text, not an extra path segment", async () => {
    // Decoding exactly once recovers the real name; decoding twice would
    // request ".../weird/file.pdb".
    await renderPage(["alice%40bvbrc", "home", "weird%252Ffile.pdb"]);

    expect(viewer.source).toEqual({
      url: "/api/workspace/view/alice%40bvbrc/home/weird%252Ffile.pdb",
      format: "pdb",
      label: "weird%2Ffile.pdb",
      kind: "workspace",
    });
  });

  it("titles the tab with the structure file's name", async () => {
    await expect(
      generateMetadata({
        // generateMetadata gets decoded segments (route-params.ts).
        params: Promise.resolve({ path: ["alice@bvbrc", "home", "model 1.cif"] }),
      }),
    ).resolves.toEqual({ title: "model 1.cif | Structure Viewer" });
    await expect(
      generateMetadata({ params: Promise.resolve({ path: undefined }) }),
    ).resolves.toEqual({ title: "Structure Viewer" });
  });
});
