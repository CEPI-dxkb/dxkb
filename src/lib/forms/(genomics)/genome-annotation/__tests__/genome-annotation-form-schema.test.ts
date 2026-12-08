import {
  completeGenomeAnnotationSchema,
  defaultGenomeAnnotationFormValues,
} from "../genome-annotation-form-schema";

const validPayload = {
  ...defaultGenomeAnnotationFormValues,
  output_path: "/e2e-test-user@patricbrc.org/home",
  output_file: "annotate-1",
  contigs: "/ws/genome.fasta",
  scientific_name: "Escherichia coli",
  taxonomy_id: "562",
  my_label: "ecoli-1",
};

describe("completeGenomeAnnotationSchema", () => {
  it("safeParse succeeds for a filled-out happy-path payload", () => {
    const result = completeGenomeAnnotationSchema.safeParse(validPayload);
    expect(result.success).toBe(true);
  });

  it("requires a taxonomy name and id when both are null", () => {
    const result = completeGenomeAnnotationSchema.safeParse({
      ...validPayload,
      scientific_name: null,
      taxonomy_id: null,
    });
    expect(result.error?.issues).toEqual([
      expect.objectContaining({
        path: ["scientific_name"],
        message: "Taxonomy Name is required",
      }),
      expect.objectContaining({
        path: ["taxonomy_id"],
        message: "Taxonomy ID is required",
      }),
    ]);
  });

  it("safeParse rejects empty contigs", () => {
    const result = completeGenomeAnnotationSchema.safeParse({
      ...validPayload,
      contigs: "",
    });
    expect(result.success).toBe(false);
  });

  it("safeParse rejects empty my_label", () => {
    const result = completeGenomeAnnotationSchema.safeParse({
      ...validPayload,
      my_label: "",
    });
    expect(result.success).toBe(false);
  });
});
