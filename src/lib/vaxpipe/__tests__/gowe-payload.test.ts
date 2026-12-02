import type { VaxpipeRunParams } from "@/lib/forms/(protein-tools)/vaxpipe/vaxpipe-form-schema";

import {
  buildVaxpipeGoweSubmission,
  defaultVaxpipeFixtures,
  vaxpipeFixtures,
  withDerivedNames,
  workspaceUri,
} from "../gowe-payload";

const params: VaxpipeRunParams = {
  structure: "/user@bvbrc/home/3ft7.pdb",
  sample: "3ft7",
  variants: ["esm", "pmpnn", "indes"],
  iterations: 200,
  mutations: 20,
  nstruct: 20,
  chain: "A",
  relax_seed: 1,
  seed_offset: 0,
  control_seed: 1,
  mutation_list_mode: "per_mutation",
  control_mode: "once_per_run",
  output_path: "/user@bvbrc/home/results",
  output_file: "run-1",
};

describe("workspaceUri", () => {
  it("makes a ws:// location from a workspace path", () => {
    expect(workspaceUri("/user@bvbrc/home/x.pdb")).toBe(
      "ws:///user@bvbrc/home/x.pdb",
    );
  });

  it("adds a missing leading slash and drops trailing ones", () => {
    expect(workspaceUri("user@bvbrc/home/out//")).toBe(
      "ws:///user@bvbrc/home/out",
    );
  });
});

describe("withDerivedNames", () => {
  it("states basename, nameroot and nameext of a File", () => {
    expect(
      withDerivedNames({ class: "File", location: "ws:///u@bvbrc/home/a.b.pdb" }),
    ).toEqual({
      class: "File",
      location: "ws:///u@bvbrc/home/a.b.pdb",
      basename: "a.b.pdb",
      nameroot: "a.b",
      nameext: ".pdb",
    });
  });

  it("treats a leading dot as part of the name, not an extension", () => {
    expect(
      withDerivedNames({ class: "File", location: "file:///x/.resfile" }),
    ).toEqual(
      expect.objectContaining({ nameroot: ".resfile", nameext: "" }),
    );
  });

  it("gives a Directory only its basename", () => {
    expect(
      withDerivedNames({ class: "Directory", location: "file:///x/perllib/" }),
    ).toEqual({
      class: "Directory",
      location: "file:///x/perllib/",
      basename: "perllib",
    });
  });

  it("leaves an entry that already has a basename alone", () => {
    const entry = { class: "File", location: "file:///a/b.xml", basename: "c.xml" } as const;
    expect(withDerivedNames(entry)).toBe(entry);
  });
});

describe("vaxpipeFixtures", () => {
  it("is the default 11 assets without an override", () => {
    expect(Object.keys(vaxpipeFixtures(undefined))).toHaveLength(11);
    expect(vaxpipeFixtures("  ")).toBe(defaultVaxpipeFixtures);
  });

  it("merges an override over the defaults key by key", () => {
    const fixtures = vaxpipeFixtures(
      JSON.stringify({
        esm_model: { class: "Directory", location: "file:///models/esm2" },
      }),
    );
    expect(fixtures.esm_model).toEqual({
      class: "Directory",
      location: "file:///models/esm2",
    });
    expect(fixtures.perl_lib).toEqual(defaultVaxpipeFixtures.perl_lib);
    expect(Object.keys(fixtures)).toHaveLength(11);
  });

  it("refuses a malformed override instead of falling back to the defaults", () => {
    expect(() => vaxpipeFixtures("{not json")).toThrow(
      "VAXPIPE_GOWE_FIXTURES is not valid JSON",
    );
    expect(() =>
      vaxpipeFixtures(JSON.stringify({ esm_model: "file:///x" })),
    ).toThrow("must map input names");
  });

  it.each([
    ["a workflow input the pipeline fixes elsewhere", "sample"],
    ["a typo of a real fixture", "esm_modle"],
  ])("refuses %s, naming it and the valid names", (_case, name) => {
    const override = JSON.stringify({
      [name]: { class: "Directory", location: "file:///models/esm2" },
    });
    expect(() => vaxpipeFixtures(override)).toThrow(
      `VAXPIPE_GOWE_FIXTURES has unknown input names: ${name}.`,
    );
    for (const valid of Object.keys(defaultVaxpipeFixtures)) {
      expect(() => vaxpipeFixtures(override)).toThrow(valid);
    }
  });

  it("names every unknown key when several are wrong", () => {
    const entry = { class: "File", location: "file:///x" };
    expect(() =>
      vaxpipeFixtures(
        JSON.stringify({ esm_model: entry, one_typo: entry, two_typo: entry }),
      ),
    ).toThrow("unknown input names: one_typo, two_typo.");
  });
});

describe("buildVaxpipeGoweSubmission", () => {
  const submission = buildVaxpipeGoweSubmission({
    params,
    workflowId: "wf_abc",
    fixtures: defaultVaxpipeFixtures,
  });

  it("names the workflow, labels the run and delivers outputs into a folder named for the run", () => {
    expect(submission.workflow_id).toBe("wf_abc");
    expect(submission.labels).toEqual({ sample: "3ft7", app: "dxkb" });
    expect(submission.output_destination).toBe(
      "ws:///user@bvbrc/home/results/run-1",
    );
  });

  it("sends the structure as a File with derived names, and every form value", () => {
    expect(submission.inputs).toEqual(
      expect.objectContaining({
        structure: {
          class: "File",
          location: "ws:///user@bvbrc/home/3ft7.pdb",
          basename: "3ft7.pdb",
          nameroot: "3ft7",
          nameext: ".pdb",
        },
        sample: "3ft7",
        iterations: 200,
        mutations: 20,
        nstruct: 20,
        variants: ["esm", "pmpnn", "indes"],
        chain: "A",
        relax_seed: 1,
        seed_offset: 0,
        control_seed: 1,
        mutation_list_mode: "per_mutation",
        control_mode: "once_per_run",
      }),
    );
  });

  it("adds the 11 fixed assets, each with derived names, for 23 inputs in all", () => {
    expect(Object.keys(submission.inputs)).toHaveLength(23);
    expect(submission.inputs.esm_model).toEqual(
      expect.objectContaining({
        class: "Directory",
        basename: "esm2_t33_650M_UR50D",
      }),
    );
    expect(submission.inputs.symmetry_script).toEqual(
      expect.objectContaining({
        basename: "make_symmdef_file.pl",
        nameroot: "make_symmdef_file",
        nameext: ".pl",
      }),
    );
  });

  it("copes with a trailing slash on the output folder", () => {
    expect(
      buildVaxpipeGoweSubmission({
        params: { ...params, output_path: "/user@bvbrc/home/results/" },
        workflowId: "wf_abc",
        fixtures: {},
      }).output_destination,
    ).toBe("ws:///user@bvbrc/home/results/run-1");
  });
});
