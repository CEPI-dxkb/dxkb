import {
  dxkbPublications,
  publicationsByYear,
  type Publication,
} from "../publications";

function paper(title: string, year: number): Publication {
  return {
    title,
    url: `https://example.org/${title}`,
    image: "/images/publications/exaflops.png",
    description: title,
    authors: "A. Author",
    doi: `10.1000/${title}`,
    year,
  };
}

describe("publicationsByYear", () => {
  it("groups by year, newest year first, keeping the list's order within a year", () => {
    const groups = publicationsByYear([
      paper("a", 2024),
      paper("b", 2025),
      paper("c", 2024),
      paper("d", 2025),
    ]);

    expect(
      groups.map(({ year, publications }) => [
        year,
        publications.map((item) => item.title),
      ]),
    ).toEqual([
      [2025, ["b", "d"]],
      [2024, ["a", "c"]],
    ]);
  });

  it("returns no groups for an empty list", () => {
    expect(publicationsByYear([])).toEqual([]);
  });
});

describe("dxkbPublications", () => {
  it("lists newest first, so the home cards and the page's groups agree", () => {
    const years = dxkbPublications.map((item) => item.year);
    expect(years).toEqual([...years].sort((a, b) => b - a));
  });
});
