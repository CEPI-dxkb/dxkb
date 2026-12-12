import {
  similarGenomeFinderFormSchema,
  defaultSimilarGenomeFinderFormValues,
} from "../similar-genome-finder-form-schema";

const validPayload = {
  ...defaultSimilarGenomeFinderFormValues,
  output_path: "/e2e-test-user@patricbrc.org/home",
  output_file: "sgf-1",
  fasta_file: "/ws/query.fasta",
};

describe("similarGenomeFinderFormSchema", () => {
  it("safeParse fails on the empty default payload (missing fasta_file, paths)", () => {
    const result = similarGenomeFinderFormSchema.safeParse(
      defaultSimilarGenomeFinderFormValues,
    );
    expect(result.success).toBe(false);
  });

  it("safeParse accepts a filled-out happy-path payload", () => {
    const result = similarGenomeFinderFormSchema.safeParse(validPayload);
    expect(result.success).toBe(true);
  });
  it("refuses a search with both Bacterial and Viral unticked", () => {
    const result = similarGenomeFinderFormSchema.safeParse({
      ...validPayload,
      include_bacterial: false,
      include_viral: false,
    });
    expect(result.error?.issues).toEqual([
      expect.objectContaining({
        path: ["include_bacterial"],
        message: "Please select at least one organism type",
      }),
    ]);
  });

  it.each([
    { include_bacterial: true, include_viral: false },
    { include_bacterial: false, include_viral: true },
  ])("accepts a single organism type %o", (flags) => {
    expect(
      similarGenomeFinderFormSchema.safeParse({ ...validPayload, ...flags })
        .success,
    ).toBe(true);
  });
});
