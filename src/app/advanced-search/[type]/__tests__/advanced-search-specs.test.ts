import { advancedSearchTypes } from "@/constants/search-info";
import {
  advancedSearchRql,
  advancedSearchSpecs,
  rangeInputId,
  type AdvancedSearchSpec,
} from "../advanced-search-specs";

function specFor(typeId: string): AdvancedSearchSpec {
  const spec = advancedSearchSpecs[typeId];
  if (!spec) throw new Error(`No ${typeId} search spec`);
  return spec;
}

function textFieldIds(spec: AdvancedSearchSpec): string[] {
  return spec.cards.flatMap((card) => card.fields.map(({ id }) => id));
}

function filledRql(spec: AdvancedSearchSpec) {
  const text: Record<string, string> = {};
  for (const id of textFieldIds(spec)) text[id] = "x";
  for (const { kind } of spec.ranges ?? []) {
    text[rangeInputId(kind, "from")] = "1";
    text[rangeInputId(kind, "to")] = "2";
  }
  return advancedSearchRql(spec, {
    text,
    flags: (spec.flags ?? []).map(({ id }) => id),
    picked: spec.anyOf?.options ?? [],
  });
}

describe("advancedSearchSpecs", () => {
  it("has one spec for every advanced search type", () => {
    expect(Object.keys(advancedSearchSpecs).toSorted()).toEqual(
      advancedSearchTypes.map(({ id }) => id).toSorted(),
    );
  });

  it.each(advancedSearchTypes.map(({ id }) => id))(
    "gives every %s input its own id and card its own title, and lists each text field once in clauseOrder",
    (typeId) => {
      const spec = specFor(typeId);
      const { anyOf } = spec;
      const ids = [
        "keyword",
        ...textFieldIds(spec),
        ...(spec.ranges ?? []).flatMap(({ kind }) => [
          rangeInputId(kind, "from"),
          rangeInputId(kind, "to"),
        ]),
        ...(spec.flags ?? []).map(({ id }) => id),
        ...(anyOf ? anyOf.options.map((option) => `${anyOf.id}-${option}`) : []),
      ];
      expect(new Set(ids).size).toBe(ids.length);
      const titles = spec.cards.map(({ title }) => title);
      expect(new Set(titles).size).toBe(titles.length);
      if (spec.clauseOrder) {
        expect(spec.clauseOrder.toSorted()).toEqual(textFieldIds(spec).toSorted());
      }
    },
  );
});

describe("advancedSearchRql", () => {
  it.each([
    [
      "genome",
      "and(eq(genome_id,x),eq(genome_name,x),eq(taxon_lineage_names,x),eq(host_name,x),eq(isolation_country,x),eq(genome_status,Complete),and(ge(collection_date,1),le(collection_date,2)),and(ge(genome_length,1),le(genome_length,2)))",
    ],
    ["taxonomy", "and(eq(taxon_id,x),eq(taxon_name,x),eq(taxon_rank,x))"],
    [
      "genome_feature",
      "and(eq(genome_id,x),eq(genome_name,x),eq(taxon_id,x),eq(accession,x),eq(feature_type,x),eq(annotation,x),eq(gene,x),eq(product,x),eq(patric_id,x),eq(refseq_locus_tag,x),eq(uniprotkb_accession,x),eq(plfam_id,x),eq(pgfam_id,x),eq(go,x))",
    ],
    [
      "strain",
      "and(eq(taxon_lineage_names,x),eq(host_group,x),eq(host_common_name,x),eq(geographic_group,x),eq(isolation_country,x),and(ge(collection_year,1),le(collection_year,2)))",
    ],
    [
      "protein_feature",
      "and(eq(genome_id,x),eq(patric_id,x),eq(source,x),eq(source_id,x),eq(description,x))",
    ],
    [
      "epitope",
      "and(eq(organism,x),eq(epitope_id,x),eq(epitope_type,x),eq(epitope_sequence,x),eq(protein_name,x),eq(protein_accession,x),or(eq(assay_results,Positive),eq(assay_results,Negative)))",
    ],
    [
      "protein_structure",
      "and(eq(taxon_lineage_names,x),eq(genome_id,x),eq(patric_id,x),eq(pdb_id,x),eq(title,x),eq(gene,x),eq(product,x),eq(method,x))",
    ],
    [
      "surveillance",
      "and(eq(pathogen_test_type,x),eq(pathogen_type,x),eq(pathogen_test_result,x),eq(subtype,x),eq(host_group,x),eq(host_common_name,x),eq(host_species,x),eq(geographic_group,x),eq(collection_country,x),and(ge(collection_year,1),le(collection_year,2)))",
    ],
    [
      "serology",
      "and(eq(test_type,x),eq(test_result,x),eq(serotype,x),eq(host_type,x),eq(host_common_name,x),eq(host_species,x),eq(geographic_group,x),eq(collection_country,x),and(ge(collection_year,1),le(collection_year,2)),and(ge(collection_date,1),le(collection_date,2)))",
    ],
    [
      "experiment",
      "and(eq(exp_id,x),eq(study_title,x),eq(study_description,x),eq(study_pi,x),eq(study_institution,x),eq(exp_title,x),eq(exp_type,x),eq(measurement_technique,x),eq(treatment_type,x),eq(treatment_name,x),eq(organism,x),eq(taxon_id,x),eq(strain,x))",
    ],
  ])("writes every filled %s input as a clause, in the form's order", (typeId, rql) => {
    expect(filledRql(specFor(typeId))).toBe(rql);
  });

  it("writes nothing for blank and whitespace-only inputs", () => {
    expect(
      advancedSearchRql(specFor("genome"), {
        text: { "genome-id": "  ", "date-from": " " },
        flags: [],
        picked: [],
      }),
    ).toBeUndefined();
  });

  it("trims a value and writes a lone clause bare", () => {
    expect(
      advancedSearchRql(specFor("taxonomy"), {
        text: { "taxon-rank": " genus " },
        flags: [],
        picked: [],
      }),
    ).toBe("eq(taxon_rank,genus)");
  });

  it("ORs picked options in the order they were picked", () => {
    expect(
      advancedSearchRql(specFor("epitope"), {
        text: {},
        flags: [],
        picked: ["Negative", "Positive"],
      }),
    ).toBe("or(eq(assay_results,Negative),eq(assay_results,Positive))");
  });
});
