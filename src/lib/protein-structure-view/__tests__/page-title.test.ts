import { proteinStructurePageTitle } from "../mode";

describe("proteinStructurePageTitle (DXKBCORE-408)", () => {
  it("titles the collection", () => {
    expect(proteinStructurePageTitle({ kind: "collection" })).toBe(
      "Protein Structures",
    );
  });

  it("names a single accession or a workspace file", () => {
    expect(
      proteinStructurePageTitle({ kind: "accession", accessions: ["6VSB"] }),
    ).toBe("6VSB | Protein Structure");
    expect(
      proteinStructurePageTitle({
        kind: "path",
        path: "/user@bvbrc/home/models/spike.cif",
      }),
    ).toBe("spike.cif | Protein Structure");
  });

  it("lists up to three accessions, then counts the rest", () => {
    expect(
      proteinStructurePageTitle({
        kind: "accession",
        accessions: ["6VSB", "6VXX"],
      }),
    ).toBe("6VSB, 6VXX | Protein Structures");
    expect(
      proteinStructurePageTitle({
        kind: "accession",
        accessions: ["1AAA", "2BBB", "3CCC", "4DDD", "5EEE"],
      }),
    ).toBe("1AAA, 2BBB, 3CCC +2 more | Protein Structures");
  });
});
