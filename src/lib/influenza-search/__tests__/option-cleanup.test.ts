import { describe, expect, it } from "vitest";

import {
  cleanCountryOptions,
  cleanFacetOptions,
  cleanSubtypeOptions,
  type FluOption,
} from "../option-cleanup";

function options(...pairs: [string, number][]): FluOption[] {
  return pairs.map(([value, count]) => ({ value, count }));
}

function values(list: readonly FluOption[]): string[] {
  return list.map((option) => option.value);
}

describe("cleanFacetOptions", () => {
  it("drops the empty and whitespace-only values and trims the rest", () => {
    expect(
      cleanFacetOptions(
        options(["", 179], ["   ", 4], ["\t", 1], [" Avian ", 70], ["Human", 60]),
      ),
    ).toEqual(options(["Avian", 70], ["Human", 60]));
  });

  it("sorts alphabetically with numbers in numeric order, ignoring the count order", () => {
    expect(
      values(
        cleanFacetOptions(
          options(
            ["H10", 1],
            ["H9", 5],
            ["H1", 9],
            ["B3.13", 2],
            ["B3.2", 3],
            ["B3.9", 4],
            ["A1", 8],
          ),
        ),
      ),
    ).toEqual(["A1", "B3.2", "B3.9", "B3.13", "H1", "H9", "H10"]);
  });

  it("sorts season codes from 00-01 through 99-00", () => {
    expect(
      values(
        cleanFacetOptions(
          options(["24-25", 27_751], ["09-10", 4_653], ["99-00", 3], ["00-01", 7]),
        ),
      ),
    ).toEqual(["00-01", "09-10", "24-25", "99-00"]);
  });

  it("keeps the data's own spelling and each value's count", () => {
    const result = cleanFacetOptions(
      options(
        ["Bar-headed goose", 3],
        ["Bar-headed Goose", 12],
        ["Not Available", 3_842],
        ["Other_Avian", 2],
        ["Other-Avian", 1_232],
      ),
    );

    expect(result).toHaveLength(5);
    expect(result).toEqual(
      expect.arrayContaining([
        { value: "Bar-headed Goose", count: 12 },
        { value: "Bar-headed goose", count: 3 },
        { value: "Not Available", count: 3_842 },
        { value: "Other_Avian", count: 2 },
        { value: "Other-Avian", count: 1_232 },
      ]),
    );
  });

  it("merges values that differ only by padding, adding their counts", () => {
    expect(
      cleanFacetOptions(options(["USA", 100], ["USA ", 2], [" USA", 1])),
    ).toEqual(options(["USA", 103]));
  });

  it("does not change its input", () => {
    const input = options(["b", 1], ["", 2], ["a", 3]);

    cleanFacetOptions(input);

    expect(input).toEqual(options(["b", 1], ["", 2], ["a", 3]));
  });

  it("leaves the three influenza B subtypes as they are returned", () => {
    expect(
      cleanFacetOptions(options(["B", 7_982], ["Yamagata", 60], ["Victoria", 68])),
    ).toEqual(options(["B", 7_982], ["Victoria", 68], ["Yamagata", 60]));
  });
});

describe("cleanSubtypeOptions", () => {
  it("keeps real subtypes, sorted with H numbers in numeric order", () => {
    expect(
      values(
        cleanSubtypeOptions(
          options(
            ["H3N2", 119_795],
            ["H10N7", 1_069],
            ["H1N1", 93_844],
            ["H5N1", 35_430],
            ["H1N2", 12_864],
            ["H9N2", 11_154],
          ),
        ),
      ),
    ).toEqual(["H1N1", "H1N2", "H3N2", "H5N1", "H9N2", "H10N7"]);
  });

  it("keeps the partial, pandemic, variant and unknown-segment forms", () => {
    const kept = [
      "H3",
      "H1",
      "H1pdm09",
      "H1N1pdm09",
      "H1N1v",
      "H3N2v",
      "H1N2v",
      "HxNx",
      "H1Nx",
      "H3Nx",
    ];

    expect(
      values(cleanSubtypeOptions(options(...kept.map((value): [string, number] => [value, 1])))).sort(),
    ).toEqual([...kept].sort());
  });

  it("drops the real junk in the influenza A list: numbers, a lone N, typos, mixed and lowercase", () => {
    const junk = [
      "1",
      "2",
      "10",
      "2-1",
      "2-6",
      "N1",
      "N2",
      "H050",
      "Mixed",
      "mixed",
      "h5n1",
      "H1n2",
      "H11N9/N2",
      "A",
    ];

    const result = cleanSubtypeOptions(
      options(["H5N1", 35_430], ...junk.map((value): [string, number] => [value, 5])),
    );

    expect(result).toEqual(options(["H5N1", 35_430]));
  });

  it("drops the lowercase duplicate of a real subtype and keeps the real one's count", () => {
    expect(
      cleanSubtypeOptions(options(["h5n1", 10], ["H5N1", 35_430])),
    ).toEqual(options(["H5N1", 35_430]));
  });

  it("adds the counts of a subtype that arrives padded, as the other lists do", () => {
    expect(
      cleanSubtypeOptions(options(["H3N2", 4], [" H3N2", 9], ["H1N1", 2])),
    ).toEqual(options(["H1N1", 2], ["H3N2", 13]));
  });

  it("keeps the H1 to H19 and N1 to N11 subtypes, and unknown (x) in either place", () => {
    const kept = [
      "H1N1",
      "H18N11",
      "H17N10",
      "H10N1",
      "H9N9",
      "H18",
      "H19",
      "H19N1",
      "H1Nx",
      "HxN11",
      "HxNx",
      "H18N11v",
    ];

    expect(
      values(cleanSubtypeOptions(options(...kept.map((value): [string, number] => [value, 1])))).sort(),
    ).toEqual([...kept].sort());
  });

  it("drops an H or N number outside the real subtypes: H0, H20, H91, N0, N12 and a leading zero", () => {
    const dropped = ["H0N1", "H20", "H20N1", "H91", "H99N2", "H1N0", "H1N12", "H3N20", "H01N2", "H1N01"];

    expect(
      cleanSubtypeOptions(options(["H5N1", 35_430], ...dropped.map((value): [string, number] => [value, 1]))),
    ).toEqual(options(["H5N1", 35_430]));
  });

  it("drops the empty string and trims what it keeps", () => {
    expect(cleanSubtypeOptions(options(["", 40_448], [" H3N2 ", 7]))).toEqual(
      options(["H3N2", 7]),
    );
  });
});

describe("cleanCountryOptions", () => {
  const unitedStates = { label: "United States", keywords: ["USA", "US", "America"] };

  it("shows the stored USA as United States, found by USA, US and America, with the value and count kept", () => {
    expect(cleanCountryOptions(options(["USA", 218_100]))).toEqual([
      { value: "USA", count: 218_100, ...unitedStates },
    ]);
  });

  it("leaves every other country as the data spells it", () => {
    const result = cleanCountryOptions(
      options(["Viet Nam", 3_112], ["South Korea", 4_528], ["Czech Republic", 254], ["Canada", 11_183]),
    );

    expect(result).toEqual(
      options(["Canada", 11_183], ["Czech Republic", 254], ["South Korea", 4_528], ["Viet Nam", 3_112]),
    );
    for (const option of result) {
      expect(option).not.toHaveProperty("label");
      expect(option).not.toHaveProperty("keywords");
    }
  });

  it("sorts the United States by its name, between United Kingdom and Uruguay", () => {
    expect(
      values(
        cleanCountryOptions(
          options(
            ["Uruguay", 20],
            ["USA", 218_100],
            ["Uzbekistan", 5],
            ["United Kingdom", 3_001],
            ["Uganda", 8],
            ["United Arab Emirates", 52],
            ["China", 27_947],
          ),
        ),
      ),
    ).toEqual([
      "China",
      "Uganda",
      "United Arab Emirates",
      "United Kingdom",
      "USA",
      "Uruguay",
      "Uzbekistan",
    ]);
  });

  it("drops the empty values, trims and merges padded spellings of USA like any other list", () => {
    expect(
      cleanCountryOptions(options(["", 179], ["USA", 100], ["USA ", 2], [" USA", 1], ["   ", 4])),
    ).toEqual([{ value: "USA", count: 103, ...unitedStates }]);
  });

  it("does not rename a lowercase usa or any value that only looks like the United States", () => {
    expect(cleanCountryOptions(options(["usa", 1], ["Usa", 2], ["US", 3]))).toEqual(
      options(["US", 3], ["usa", 1], ["Usa", 2]),
    );
  });

  it("keeps a country the data already spells United States apart from USA", () => {
    const result = cleanCountryOptions(options(["United States", 9], ["USA", 218_100]));

    // USA keeps its own name, so the two options never read the same.
    expect(result).toEqual(options(["United States", 9], ["USA", 218_100]));
  });

  it("does not take a name from the object prototype for a value like constructor", () => {
    expect(cleanCountryOptions(options(["constructor", 1], ["toString", 2]))).toEqual(
      options(["constructor", 1], ["toString", 2]),
    );
  });

  it("does not change its input", () => {
    const input = options(["USA", 5], ["", 2], ["Canada", 3]);

    cleanCountryOptions(input);

    expect(input).toEqual(options(["USA", 5], ["", 2], ["Canada", 3]));
  });
});
