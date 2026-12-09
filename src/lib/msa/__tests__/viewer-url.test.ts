import {
  derivedTreePath,
  hasDotSegment,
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
    // Only dot segments are refused here (below): the route's tree reader
    // reports any other path it cannot open as a failure to load the tree.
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

describe("hasDotSegment", () => {
  it.each(["..", ".", " .. ", "/u/../x.afa", "/u/./x.afa", "../../auth/profile", "/../../auth/profile"])(
    "finds a dot segment in %j",
    (path) => {
      expect(hasDotSegment(path)).toBe(true);
    },
  );

  it.each(["/u/home/x.afa", "/u/a.b/c..d.afa", "/u/home/.Ftsl/x.afa", "/u/...", "/u/%2e%2e/x.afa", ""])(
    "finds none in %j",
    (path) => {
      expect(hasDotSegment(path)).toBe(false);
    },
  );
});

describe("msaLocationFromRoute with a dot segment", () => {
  const invalid = { invalid: "dot-segment" };

  it("refuses an alignment path with a .. segment", () => {
    expect(msaLocationFromRoute(["u", "..", "x.afa"], null)).toEqual(invalid);
  });

  it("refuses a segment whose encoded slashes decode into .. segments", () => {
    // `/viewer/msa/u%40bvbrc/..%2F..%2Fauth%2Fprofile`, decoded per segment.
    expect(
      msaLocationFromRoute(["u@bvbrc", "../../auth/profile"], null),
    ).toEqual(invalid);
  });

  it("refuses a %2e%2e segment once the route has decoded it", () => {
    expect(
      msaLocationFromRoute(["u", decodeURIComponent("%2e%2e"), "x.afa"], null),
    ).toEqual(invalid);
    expect(msaLocationFromRoute(["u", ".", "x.afa"], null)).toEqual(invalid);
  });

  it("refuses an explicit tree with a dot segment", () => {
    expect(
      msaLocationFromRoute(["u", "home", "x.afa"], "/../../auth/profile"),
    ).toEqual(invalid);
    expect(
      msaLocationFromRoute(["u", "home", "x.afa"], "/u/home/./t.nwk"),
    ).toEqual(invalid);
  });

  it("keeps names that only contain dots", () => {
    expect(msaLocationFromRoute(["u", "a.b", "c..d.afa"], "/u/.Ftsl/t..nwk")).toEqual({
      alignmentPath: "/u/a.b/c..d.afa",
      treePath: "/u/.Ftsl/t..nwk",
      treeIsExplicit: true,
    });
  });
});
