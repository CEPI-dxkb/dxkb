import {
  derivedTreePath,
  msaLocationFromRoute,
  msaViewerHref,
  msaViewerLocation,
} from "../viewer-url";

const alignment = "/user@bvbrc/home/AMR Workshops/MSA & SNP/.Ftsl/Ftsl.afa";
const tree = "/user@bvbrc/home/AMR Workshops/MSA & SNP/.Ftsl/Ftsl_fasttree.nwk";

describe("msaViewerHref", () => {
  it("keeps the workspace path readable and puts the tree in ?tree=", () => {
    const href = msaViewerHref(alignment, tree);
    expect(href.startsWith("/viewer/msa/user@bvbrc/home/")).toBe(true);
    expect(href).not.toContain("%2F");
    expect(href).toContain("?tree=");
  });

  it("has no query without a tree", () => {
    expect(msaViewerHref(alignment)).not.toContain("?");
    expect(msaViewerHref(alignment, null)).not.toContain("?");
    expect(msaViewerHref(alignment, "")).not.toContain("?");
  });

  it("round-trips through msaLocationFromRoute", () => {
    const { pathname, search } = msaViewerLocation(alignment, tree);
    const segments = pathname
      .replace("/viewer/msa/", "")
      .split("/")
      .map((segment) => decodeURIComponent(segment));
    const treeParam = new URLSearchParams(search).get("tree");
    expect(msaLocationFromRoute(segments, treeParam)).toEqual({
      alignmentPath: alignment,
      treePath: tree,
      treeIsExplicit: true,
    });
  });
});

describe("derivedTreePath", () => {
  it("swaps .afa for _fasttree.nwk, case-insensitively", () => {
    expect(derivedTreePath("/u/home/x.afa")).toBe("/u/home/x_fasttree.nwk");
    expect(derivedTreePath("/u/home/x.AFA")).toBe("/u/home/x_fasttree.nwk");
  });
  it("is null for other extensions", () => {
    expect(derivedTreePath("/u/home/x.fasta")).toBeNull();
  });
});

describe("msaLocationFromRoute", () => {
  it("is null with no segments", () => {
    expect(msaLocationFromRoute([], null)).toBeNull();
  });
  it("derives the tree when none is given", () => {
    expect(msaLocationFromRoute(["u", "home", "x.afa"], null)).toEqual({
      alignmentPath: "/u/home/x.afa",
      treePath: "/u/home/x_fasttree.nwk",
      treeIsExplicit: false,
    });
  });
  it("derives the tree when ?tree= is empty", () => {
    expect(msaLocationFromRoute(["u", "home", "x.afa"], "")).toEqual({
      alignmentPath: "/u/home/x.afa",
      treePath: "/u/home/x_fasttree.nwk",
      treeIsExplicit: false,
    });
  });
  it("passes an explicit tree through unchanged, even when it is not an absolute workspace path", () => {
    // No validation here: the route's tree reader (Task 4) reports a path it
    // cannot open as a failure to load the tree.
    expect(msaLocationFromRoute(["u", "x.afa"], "relative/tree.nwk")).toEqual({
      alignmentPath: "/u/x.afa",
      treePath: "relative/tree.nwk",
      treeIsExplicit: true,
    });
  });
  it("has no tree for a non-.afa file", () => {
    expect(msaLocationFromRoute(["u", "x.fasta"], null)).toEqual({
      alignmentPath: "/u/x.fasta",
      treePath: null,
      treeIsExplicit: false,
    });
  });
});
