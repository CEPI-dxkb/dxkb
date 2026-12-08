import { msaResultPaths } from "../result-paths";

describe("msaResultPaths", () => {
  it("points into the job's hidden folder", () => {
    expect(msaResultPaths("/u@bvbrc/home/AMR/", "Ftsl run")).toEqual({
      folder: "/u@bvbrc/home/AMR/.Ftsl run",
      alignment: "/u@bvbrc/home/AMR/.Ftsl run/Ftsl run.afa",
      tree: "/u@bvbrc/home/AMR/.Ftsl run/Ftsl run_fasttree.nwk",
    });
  });
});
