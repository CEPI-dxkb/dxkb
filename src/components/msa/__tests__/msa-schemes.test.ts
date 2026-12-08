import {
  defaultNucleotideScheme,
  defaultProteinScheme,
  defaultSchemeFor,
  schemesFor,
} from "../msa-schemes";

const sharedIds = ["percent_identity_dynamic", "none"];

function ids(nucleotide: boolean) {
  return schemesFor(nucleotide).map(({ id }) => id);
}

describe("schemesFor", () => {
  it("leads protein alignments with MAEditor and offers the protein palettes", () => {
    const protein = ids(false);

    expect(protein[0]).toBe("maeditor");
    expect(protein).toEqual(
      expect.arrayContaining([
        "clustalx_protein",
        "jalview_hydrophobicity",
        "jalview_zappo",
        "jalview_taylor",
        ...sharedIds,
      ]),
    );
  });

  it("leads nucleotide alignments with the nucleotide palette and offers no protein-only one", () => {
    const nucleotide = ids(true);
    const proteinOnly = ids(false).filter((id) => !sharedIds.includes(id));

    expect(nucleotide[0]).toBe("nucleotide");
    expect(nucleotide).toEqual(
      expect.arrayContaining(["rainbow_dna", "clustalx_dna", ...sharedIds]),
    );
    expect(nucleotide.filter((id) => proteinOnly.includes(id))).toEqual([]);
  });

  it.each([false, true])("lists each id once (nucleotide: %s)", (nucleotide) => {
    const list = ids(nucleotide);

    expect(new Set(list).size).toBe(list.length);
  });

  it("labels schemes in plain words", () => {
    const labels = Object.fromEntries(
      [...schemesFor(false), ...schemesFor(true)].map(({ id, label }) => [
        id,
        label,
      ]),
    );

    expect(labels).toEqual(
      expect.objectContaining({
        maeditor: "MAEditor",
        clustalx_protein: "Clustal X",
        jalview_hydrophobicity: "Hydrophobicity",
        jalview_zappo: "Zappo",
        jalview_taylor: "Taylor",
        lesk: "Lesk",
        cinema: "Cinema",
        percent_identity_dynamic: "Percent identity",
        none: "No color",
        nucleotide: "Nucleotide",
        rainbow_dna: "Rainbow",
      }),
    );
  });
});

describe("defaultSchemeFor", () => {
  it("colors DNA and RNA with the nucleotide palette and protein with MAEditor", () => {
    expect(defaultSchemeFor(true)).toBe("nucleotide");
    expect(defaultSchemeFor(false)).toBe("maeditor");
    expect(defaultNucleotideScheme).toBe("nucleotide");
    expect(defaultProteinScheme).toBe("maeditor");
  });
});
