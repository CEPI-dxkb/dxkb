import { generateMetadata } from "../page";

describe("advanced search page title (DXKBCORE-408)", () => {
  it("names the data type being searched", async () => {
    await expect(
      generateMetadata({ params: Promise.resolve({ type: "genomes" }) }),
    ).resolves.toEqual({ title: "Genomes | Advanced Search" });
  });

  it("falls back to Advanced Search for an unknown type", async () => {
    await expect(
      generateMetadata({ params: Promise.resolve({ type: "no-such-type" }) }),
    ).resolves.toEqual({ title: "Advanced Search" });
  });
});
