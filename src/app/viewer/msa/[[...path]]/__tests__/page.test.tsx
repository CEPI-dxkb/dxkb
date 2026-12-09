import { render, screen } from "@testing-library/react";

import MsaViewerPage, { generateMetadata } from "../page";

const viewer = vi.hoisted(() => ({
  props: undefined as { path?: string[]; tree?: string } | undefined,
}));

// The real viewer reads workspace files and loads react-msaview; capture the
// props the page hands it instead.
vi.mock("../msa-viewer", () => ({
  MsaViewer: (props: { path?: string[]; tree?: string }) => {
    viewer.props = props;
    return <div data-testid="msa-viewer" />;
  },
}));

beforeEach(() => {
  viewer.props = undefined;
});

/** `page.tsx` is an async server component: resolve it, then render what it returns. */
async function renderPage(
  path?: string[],
  searchParams: { tree?: string | string[] } = {},
) {
  render(
    await MsaViewerPage({
      params: Promise.resolve({ path }),
      searchParams: Promise.resolve(searchParams),
    }),
  );
}

describe("/viewer/msa/[[...path]] route composition", () => {
  it("hands the viewer the catch-all segments still percent-encoded", async () => {
    // Next gives a page component each segment encoded; the client viewer
    // decodes them once (decoding here too would double-decode).
    await renderPage(["alice%40bvbrc", "home", "my%20run", "Ftsl.afa"]);

    expect(screen.getByTestId("msa-viewer")).toBeInTheDocument();
    expect(viewer.props).toEqual({
      path: ["alice%40bvbrc", "home", "my%20run", "Ftsl.afa"],
      tree: undefined,
    });
  });

  it("forwards ?tree= as the decoded value searchParams already carries", async () => {
    await renderPage(["alice%40bvbrc", "home", "Ftsl.afa"], {
      tree: "/alice@bvbrc/home/my run/Ftsl_fasttree.nwk",
    });

    expect(viewer.props?.tree).toBe("/alice@bvbrc/home/my run/Ftsl_fasttree.nwk");
  });

  it("takes the first of a repeated ?tree=", async () => {
    await renderPage(["a.afa"], { tree: ["/u@r/home/one.nwk", "/u@r/home/two.nwk"] });

    expect(viewer.props?.tree).toBe("/u@r/home/one.nwk");
  });

  it("passes a bare /viewer/msa through with no path", async () => {
    await renderPage(undefined);

    expect(viewer.props).toEqual({ path: undefined, tree: undefined });
  });

  it("titles the tab with the alignment file's name", async () => {
    await expect(
      generateMetadata({
        // generateMetadata gets decoded segments (route-params.ts).
        params: Promise.resolve({ path: ["alice@bvbrc", "home", "my run", "x.afa"] }),
        searchParams: Promise.resolve({}),
      }),
    ).resolves.toEqual({ title: "x.afa | MSA Viewer" });
    await expect(
      generateMetadata({
        params: Promise.resolve({ path: undefined }),
        searchParams: Promise.resolve({}),
      }),
    ).resolves.toEqual({ title: "MSA Viewer" });
    await expect(
      generateMetadata({
        params: Promise.resolve({ path: [] }),
        searchParams: Promise.resolve({}),
      }),
    ).resolves.toEqual({ title: "MSA Viewer" });
  });
});
