import type { ServiceFormApi } from "@/lib/services/service-definition";

import {
  defaultProteomeComparisonFormValues,
  type ProteomeComparisonFormData,
} from "../proteome-comparison-form-schema";
import { proteomeComparisonService } from "../proteome-comparison-service";

function recordingForm() {
  const values = new Map<string, unknown>();
  const form: ServiceFormApi<ProteomeComparisonFormData> = {
    getFieldValue: (field) => defaultProteomeComparisonFormValues[field],
    setFieldValue: (field, value) => {
      values.set(field, value);
    },
  };
  return { form, values };
}

function rerun(rerunData: Record<string, unknown>) {
  const { form, values } = recordingForm();
  proteomeComparisonService.rerun?.onApply?.(rerunData, form, []);
  return values;
}

function comparisonItems(values: Map<string, unknown>) {
  const items = values.get("comparison_items") as
    | Record<string, unknown>[]
    | undefined;
  return items?.map(({ id: _id, ...rest }) => rest);
}

describe("proteomeComparisonService rerun", () => {
  it("converts coverage and identity fractions back to percent", () => {
    const values = rerun({ min_seq_cov: 0.3, min_ident: 0.1 });
    expect(values.get("min_seq_cov")).toBe(30);
    expect(values.get("min_ident")).toBe(10);
  });

  it("reads reference_genome_index as 1-based into genome_ids and keeps the others as comparisons", () => {
    const values = rerun({
      genome_ids: ["1.1", "2.2", "3.3"],
      reference_genome_index: 2,
    });
    expect(values.get("ref_source_type")).toBe("genome");
    expect(values.get("ref_genome_id")).toBe("2.2");
    expect(comparisonItems(values)).toEqual([
      { name: "1.1", genome_id: "1.1", type: "genome" },
      { name: "3.3", genome_id: "3.3", type: "genome" },
    ]);
  });

  it("continues the index into user_genomes after the genome ids", () => {
    const values = rerun({
      genome_ids: ["1.1"],
      user_genomes: ["/u/home/a.fa", "/u/home/b.fa"],
      reference_genome_index: 3,
    });
    expect(values.get("ref_source_type")).toBe("fasta");
    expect(values.get("ref_fasta_file")).toBe("/u/home/b.fa");
    expect(comparisonItems(values)).toEqual([
      { name: "1.1", genome_id: "1.1", type: "genome" },
      { name: "a.fa", path: "/u/home/a.fa", type: "fasta" },
    ]);
  });

  it("continues the index into user_feature_groups after genomes and FASTA files", () => {
    const values = rerun({
      genome_ids: ["1.1"],
      user_genomes: ["/u/home/a.fa"],
      user_feature_groups: ["/u/home/fg1", "/u/home/fg2"],
      reference_genome_index: 4,
    });
    expect(values.get("ref_source_type")).toBe("feature_group");
    expect(values.get("ref_feature_group")).toBe("/u/home/fg2");
    expect(comparisonItems(values)).toEqual([
      { name: "1.1", genome_id: "1.1", type: "genome" },
      { name: "a.fa", path: "/u/home/a.fa", type: "fasta" },
      { name: "fg1", path: "/u/home/fg1", type: "feature_group" },
    ]);
  });

  it("accepts a single genome id collapsed to a string", () => {
    const values = rerun({ genome_ids: "9.9", reference_genome_index: 1 });
    expect(values.get("ref_genome_id")).toBe("9.9");
    expect(values.has("comparison_items")).toBe(false);
  });
});
