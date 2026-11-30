import { defaultViewDescriptors } from "../default-nav-items";

describe("defaultViewDescriptors", () => {
  it("lists the 11 default views in fixed order", () => {
    expect(defaultViewDescriptors.map((descriptor) => descriptor.key)).toEqual([
      "overview",
      "phylogeny",
      "taxa-tree",
      "genomes",
      "sequences",
      "features",
      "protein-structures",
      "domains-and-motifs",
      "epitopes",
      "experiments",
      "interactions",
    ]);
  });
});
