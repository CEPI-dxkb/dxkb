import { blastResultPaths } from "../result-paths";

describe("blastResultPaths", () => {
  it("points at the hidden job folder next to the job result", () => {
    expect(blastResultPaths("/u@bvbrc/home/blast", "b1")).toEqual({
      folder: "/u@bvbrc/home/blast/.b1",
      json: "/u@bvbrc/home/blast/.b1/blast_out.json",
      metadata: "/u@bvbrc/home/blast/.b1/blast_out.metadata.json",
    });
  });

  it("ignores a trailing slash on the output path", () => {
    expect(blastResultPaths("/u@bvbrc/home/", "b1")).toEqual({
      folder: "/u@bvbrc/home/.b1",
      json: "/u@bvbrc/home/.b1/blast_out.json",
      metadata: "/u@bvbrc/home/.b1/blast_out.metadata.json",
    });
  });

  it("keeps spaces in the folder and file names", () => {
    expect(blastResultPaths("/u@bvbrc/home/My Runs", "run 1").folder).toBe(
      "/u@bvbrc/home/My Runs/.run 1",
    );
  });
});
