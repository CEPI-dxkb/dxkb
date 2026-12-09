import { msaResultPaths } from "../result-paths";
import { derivedTreePath } from "../viewer-url";

describe("msaResultPaths", () => {
  it("points into the job's hidden folder", () => {
    expect(msaResultPaths("/u@bvbrc/home/AMR/", "Ftsl run")).toEqual({
      folder: "/u@bvbrc/home/AMR/.Ftsl run",
      alignment: "/u@bvbrc/home/AMR/.Ftsl run/Ftsl run.afa",
      tree: "/u@bvbrc/home/AMR/.Ftsl run/Ftsl run_fasttree.nwk",
    });
  });

  it("names the tree the viewer derives from the alignment, so links need not pass it", () => {
    const paths = msaResultPaths("/u@bvbrc/home/AMR", "Ftsl");
    expect(derivedTreePath(paths.alignment)).toBe(paths.tree);
  });
});
