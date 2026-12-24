import { msaFeatureGroupPrefill } from "../msa-feature-group-prefill";

const group = "/alice@bvbrc/home/Feature Groups/HA features";

describe("msaFeatureGroupPrefill", () => {
  it("names the group as unaligned DNA input for Mafft", () => {
    expect(msaFeatureGroupPrefill(group, "/alice@bvbrc/home/Out")).toStrictEqual({
      input_status: "unaligned",
      input_type: "input_group",
      feature_groups: [group],
      alphabet: "dna",
      aligner: "Mafft",
      output_path: "/alice@bvbrc/home/Out",
    });
  });

  it("leaves the output folder out when the user has no default", () => {
    expect(msaFeatureGroupPrefill(group, undefined)).not.toHaveProperty(
      "output_path",
    );
  });
});
