import { buildResultsManifest } from "../manifest";

type Json = Record<string, unknown>;

const home = "e2e@bvbrc/home/Vaxpipe/3ft7";

const fileNames = {
  frequency_csvs: "frequency",
  energy_summary_csvs: "energy_delta_by_mutation",
  energy_samples_csvs: "energy_delta_samples",
} as const;

function file(location: string, basename?: string, size = 1234): Json {
  return {
    class: "File",
    location,
    ...(basename === undefined ? {} : { basename }),
    size,
  };
}

/** `outputs` as GoWe delivers them: one File per branch in `variants` order. */
function outputsFor(
  variants: readonly string[],
  options: { sample?: string; root?: string } = {},
): Json {
  const { sample = "3ft7", root = `ws:///${home}` } = options;
  const result: Json = {};
  for (const [key, suffix] of Object.entries(fileNames)) {
    result[key] = variants.map((variant) => {
      const basename = `${sample}_${variant}_${suffix}.csv`;
      return file(`${root}/${basename}`, basename);
    });
  }
  return result;
}

function submission(overrides: Json = {}): Json {
  return {
    id: "sub_test",
    state: "COMPLETED",
    labels: { sample: "3ft7", app: "dxkb" },
    inputs: {
      sample: "3ft7",
      chain: "A",
      variants: ["esm", "pmpnn"],
      structure: file(
        "file:///tmp/gowe-ws-stage/sub_test/3ft7.pdb",
        "3ft7.pdb",
      ),
    },
    submitted_inputs: {
      sample: "3ft7",
      chain: "A",
      variants: ["esm", "pmpnn"],
      iterations: 200,
      mutations: 20,
      nstruct: 20,
      mutation_list_mode: "per_mutation",
      structure: file("ws:///e2e@bvbrc/home/in/3ft7.pdb", "3ft7.pdb"),
    },
    output_destination: `ws:///${home}`,
    output_state: "delivered",
    outputs: outputsFor(["esm", "pmpnn"]),
    ...overrides,
  };
}

function without(record: Json, key: string): Json {
  return Object.fromEntries(
    Object.entries(record).filter(([name]) => name !== key),
  );
}

function withOutputs(
  patch: Json,
  variants: readonly string[] = ["esm", "pmpnn"],
) {
  return submission({ outputs: { ...outputsFor(variants), ...patch } });
}

describe("buildResultsManifest: a usable run", () => {
  const manifest = buildResultsManifest(submission());

  it("passes the gate", () => {
    expect(manifest.problems).toEqual([]);
  });

  it("reads identity, chain, variants and folder", () => {
    expect(manifest.submissionId).toBe("sub_test");
    expect(manifest.sample).toBe("3ft7");
    expect(manifest.chain).toBe("A");
    expect(manifest.variants).toEqual(["esm", "pmpnn"]);
    expect(manifest.folderPath).toBe(`/${home}`);
  });

  it("lists each variant's three files as workspace paths, in variants order", () => {
    expect(manifest.branches).toEqual([
      {
        branch: "esm",
        frequency: {
          path: `/${home}/3ft7_esm_frequency.csv`,
          basename: "3ft7_esm_frequency.csv",
          sizeBytes: 1234,
        },
        energySummary: {
          path: `/${home}/3ft7_esm_energy_delta_by_mutation.csv`,
          basename: "3ft7_esm_energy_delta_by_mutation.csv",
          sizeBytes: 1234,
        },
        energySamples: {
          path: `/${home}/3ft7_esm_energy_delta_samples.csv`,
          basename: "3ft7_esm_energy_delta_samples.csv",
          sizeBytes: 1234,
        },
      },
      expect.objectContaining({ branch: "pmpnn" }),
    ]);
  });

  it("takes the structure from submitted_inputs, not the staging path", () => {
    expect(manifest.structure).toEqual({
      path: "/e2e@bvbrc/home/in/3ft7.pdb",
      source: "input",
    });
  });

  it("lists scalar submitted inputs as parameters", () => {
    expect(manifest.parameters).toEqual([
      { label: "Sample", value: "3ft7" },
      { label: "Chain", value: "A" },
      { label: "Variants", value: "esm, pmpnn" },
      { label: "Iterations", value: "200" },
      { label: "Mutations", value: "20" },
      { label: "Nstruct", value: "20" },
      { label: "Mutation list mode", value: "per_mutation" },
    ]);
  });

  it("never carries the raw outputs", () => {
    expect(manifest).not.toHaveProperty("outputs");
    expect(JSON.stringify(manifest)).not.toContain("frequency_csvs");
    expect(JSON.stringify(manifest)).not.toContain("class");
  });
});

describe("buildResultsManifest: the strict gate", () => {
  it("reports a state that is not COMPLETED, first", () => {
    const { problems } = buildResultsManifest(
      submission({ state: "RUNNING", outputs: null }),
    );
    expect(problems[0]).toMatch(/RUNNING.*not COMPLETED/);
    expect(problems[1]).toMatch(/no `outputs` at all/);
  });

  it("reads the state case-insensitively", () => {
    expect(
      buildResultsManifest(submission({ state: "completed" })).problems,
    ).toEqual([]);
  });

  it("rejects COMPLETED with outputs null (GoWe's known failure mode)", () => {
    const { problems } = buildResultsManifest(submission({ outputs: null }));
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/no `outputs` at all/);
    expect(problems[0]).toMatch(/known GoWe failure mode/);
  });

  it("rejects COMPLETED with outputs absent", () => {
    const { problems } = buildResultsManifest(without(submission(), "outputs"));
    expect(problems[0]).toMatch(/no `outputs` at all/);
  });

  it.each([
    ["an empty object", {}],
    ["an array", [1, 2]],
    ["a string", "outputs"],
    ["a number", 5],
  ])("rejects outputs that are %s", (_label, outputs) => {
    const { problems } = buildResultsManifest(submission({ outputs }));
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/empty or not an object/);
  });

  it.each(Object.keys(fileNames))("rejects a null %s", (key) => {
    const { problems } = buildResultsManifest(withOutputs({ [key]: null }));
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain(key);
    expect(problems[0]).toMatch(/null or absent/);
  });

  it("rejects an absent required key", () => {
    const outputs = outputsFor(["esm", "pmpnn"]);
    delete outputs.energy_summary_csvs;
    const { problems } = buildResultsManifest(submission({ outputs }));
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("energy_summary_csvs");
  });

  it("rejects an empty list", () => {
    const { problems } = buildResultsManifest(
      withOutputs({ energy_samples_csvs: [] }),
    );
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("energy_samples_csvs");
    expect(problems[0]).toMatch(/empty list/);
  });

  it("reports every missing key, in order", () => {
    const { problems } = buildResultsManifest(
      withOutputs({ frequency_csvs: null, energy_samples_csvs: [] }),
    );
    expect(problems).toHaveLength(2);
    expect(problems[0]).toContain("frequency_csvs");
    expect(problems[1]).toContain("energy_samples_csvs");
  });

  it("rejects an empty (size 0) file by name", () => {
    const { problems } = buildResultsManifest(
      withOutputs({
        energy_summary_csvs: [
          file(
            `ws:///${home}/3ft7_esm_energy_delta_by_mutation.csv`,
            "3ft7_esm_energy_delta_by_mutation.csv",
            0,
          ),
          file(
            `ws:///${home}/3ft7_pmpnn_energy_delta_by_mutation.csv`,
            "3ft7_pmpnn_energy_delta_by_mutation.csv",
          ),
        ],
      }),
    );
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("3ft7_esm_energy_delta_by_mutation.csv");
    expect(problems[0]).toMatch(/empty file/);
  });

  it.each([
    [
      "has no size",
      { class: "File", location: "ws:///a/b.csv", basename: "b.csv" },
      /size/,
    ],
    [
      "has a string size",
      {
        class: "File",
        location: "ws:///a/b.csv",
        basename: "b.csv",
        size: "12",
      },
      /size/,
    ],
    [
      "has no location",
      { class: "File", basename: "b.csv", size: 5 },
      /location/,
    ],
    [
      "has an empty location",
      { class: "File", location: "", basename: "b.csv", size: 5 },
      /location/,
    ],
    [
      "is not a File",
      { class: "Directory", location: "ws:///a/b", basename: "b", size: 5 },
      /not a File/,
    ],
    ["is null", null, /not a File/],
    ["is a string", "ws:///a/b.csv", /not a File/],
  ])("rejects an entry that %s", (_label, entry, pattern) => {
    const { problems } = buildResultsManifest(
      withOutputs({ frequency_csvs: [entry] }, ["esm"]),
    );
    expect(problems.some((problem) => pattern.test(problem))).toBe(true);
    expect(problems.some((problem) => /frequency_csvs/.test(problem))).toBe(
      true,
    );
  });

  it("says a file:// output has not been delivered to the workspace yet", () => {
    const { problems } = buildResultsManifest(
      submission({
        outputs: outputsFor(["esm", "pmpnn"], {
          root: "file:///scout/gowe/sub_test",
        }),
      }),
    );
    expect(problems).toContain(
      "3ft7_esm_frequency.csv has not been delivered to the workspace yet",
    );
    expect(problems).toContain(
      "3ft7_pmpnn_energy_delta_samples.csv has not been delivered to the workspace yet",
    );
    expect(problems).toHaveLength(6);
  });

  it("treats a location that walks out of its folder (..) as not delivered, and lists no file for it", () => {
    const manifest = buildResultsManifest(
      submission({
        outputs: outputsFor(["esm", "pmpnn"], {
          root: "ws:///e2e@bvbrc/home/../../other@bvbrc/home",
        }),
      }),
    );
    expect(manifest.problems).toContain(
      "3ft7_esm_frequency.csv has not been delivered to the workspace yet",
    );
    expect(manifest.problems).toHaveLength(6);
    for (const branch of manifest.branches) {
      expect(branch.frequency).toBeNull();
      expect(branch.energySummary).toBeNull();
      expect(branch.energySamples).toBeNull();
    }
  });

  it("gives no folder or input structure for a path with a .. segment", () => {
    const manifest = buildResultsManifest(
      submission({
        output_destination: "ws:///e2e@bvbrc/home/../../other@bvbrc/home",
        submitted_inputs: {
          sample: "3ft7",
          chain: "A",
          variants: ["esm", "pmpnn"],
          structure: file("ws:///e2e@bvbrc/home/../x/3ft7.pdb", "3ft7.pdb"),
        },
      }),
    );
    expect(manifest.folderPath).toBeNull();
    expect(manifest.structure).toBeNull();
  });

  it("does not list an undelivered file in the branches", () => {
    const manifest = buildResultsManifest(
      submission({
        outputs: outputsFor(["esm", "pmpnn"], {
          root: "file:///scout/gowe/sub_test",
        }),
      }),
    );
    for (const branch of manifest.branches) {
      expect(branch.frequency).toBeNull();
      expect(branch.energySummary).toBeNull();
      expect(branch.energySamples).toBeNull();
    }
  });

  it("orders the reasons: state, outputs, keys, entry shape, delivery, matching", () => {
    const { problems } = buildResultsManifest(
      submission({
        state: "FAILED",
        outputs: {
          frequency_csvs: null,
          energy_summary_csvs: [
            file("file:///x/s.csv", "s.csv"),
            file("ws:///x/z.csv", "z.csv", 0),
          ],
          energy_samples_csvs: [file("ws:///x/p.csv", "p.csv")],
        },
      }),
    );
    expect(problems).toHaveLength(5);
    expect(problems[0]).toMatch(/FAILED.*not COMPLETED/);
    expect(problems[1]).toContain("frequency_csvs");
    expect(problems[2]).toMatch(/z\.csv.*empty file/);
    expect(problems[3]).toBe(
      "s.csv has not been delivered to the workspace yet",
    );
    // One file for two methods, and its name does not say which.
    expect(problems[4]).toBe(
      "Required output `energy_samples_csvs` lists 1 file for 2 design methods, and p.csv is not named after its method, so the files cannot be matched to design branches.",
    );
  });

  it("reports every missing key before any entry's shape, even when the bad entry is in an earlier slot", () => {
    const { problems } = buildResultsManifest(
      withOutputs({
        frequency_csvs: [
          file(
            `ws:///${home}/3ft7_esm_frequency.csv`,
            "3ft7_esm_frequency.csv",
            0,
          ),
          file(
            `ws:///${home}/3ft7_pmpnn_frequency.csv`,
            "3ft7_pmpnn_frequency.csv",
          ),
        ],
        energy_summary_csvs: null,
        energy_samples_csvs: [],
      }),
    );
    expect(problems).toHaveLength(3);
    expect(problems[0]).toBe("Required output `energy_summary_csvs` is null or absent.");
    expect(problems[1]).toMatch(/`energy_samples_csvs` is an empty list/);
    expect(problems[2]).toMatch(/3ft7_esm_frequency\.csv is an empty file/);
  });

  it("wraps a single File object in an array", () => {
    const manifest = buildResultsManifest(
      submission({
        submitted_inputs: { variants: ["esm"], sample: "3ft7" },
        outputs: {
          frequency_csvs: file(
            `ws:///${home}/3ft7_esm_frequency.csv`,
            "3ft7_esm_frequency.csv",
          ),
          energy_summary_csvs: file(
            `ws:///${home}/3ft7_esm_energy_delta_by_mutation.csv`,
            "3ft7_esm_energy_delta_by_mutation.csv",
          ),
          energy_samples_csvs: file(
            `ws:///${home}/3ft7_esm_energy_delta_samples.csv`,
            "3ft7_esm_energy_delta_samples.csv",
          ),
        },
      }),
    );
    expect(manifest.problems).toEqual([]);
    expect(manifest.branches).toHaveLength(1);
    expect(manifest.branches[0].frequency?.basename).toBe(
      "3ft7_esm_frequency.csv",
    );
  });

  it("reports when no design method has all three files", () => {
    const { problems } = buildResultsManifest(
      submission({
        outputs: {
          frequency_csvs: [
            file(
              `ws:///${home}/3ft7_esm_frequency.csv`,
              "3ft7_esm_frequency.csv",
            ),
          ],
          energy_summary_csvs: [
            file(
              `ws:///${home}/3ft7_pmpnn_energy_delta_by_mutation.csv`,
              "3ft7_pmpnn_energy_delta_by_mutation.csv",
            ),
          ],
          energy_samples_csvs: [
            file(
              `ws:///${home}/3ft7_pmpnn_energy_delta_samples.csv`,
              "3ft7_pmpnn_energy_delta_samples.csv",
            ),
          ],
        },
      }),
    );
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/No design method has all three result files/);
  });
});

describe("buildResultsManifest: matching files to branches", () => {
  it("matches by file name after stripping the sample prefix", () => {
    // sample "esm_a": a naive "contains esm" rule would read every file as esm.
    const manifest = buildResultsManifest(
      submission({
        labels: { sample: "esm_a" },
        inputs: { sample: "esm_a" },
        submitted_inputs: { sample: "esm_a", variants: ["esm", "pmpnn"] },
        outputs: outputsFor(["esm", "pmpnn"], { sample: "esm_a" }),
      }),
    );
    expect(manifest.problems).toEqual([]);
    expect(manifest.branches[0].branch).toBe("esm");
    expect(manifest.branches[0].frequency?.basename).toBe(
      "esm_a_esm_frequency.csv",
    );
    expect(manifest.branches[1].branch).toBe("pmpnn");
    expect(manifest.branches[1].frequency?.basename).toBe(
      "esm_a_pmpnn_frequency.csv",
    );
  });

  it("matches by name even when the array order differs from variants", () => {
    const manifest = buildResultsManifest(
      submission({
        submitted_inputs: { sample: "3ft7", variants: ["pmpnn", "esm"] },
        outputs: outputsFor(["esm", "pmpnn"]),
      }),
    );
    expect(manifest.problems).toEqual([]);
    expect(manifest.branches.map((branch) => branch.branch)).toEqual([
      "pmpnn",
      "esm",
    ]);
    expect(manifest.branches[0].frequency?.basename).toBe(
      "3ft7_pmpnn_frequency.csv",
    );
    expect(manifest.branches[1].frequency?.basename).toBe(
      "3ft7_esm_frequency.csv",
    );
  });

  it("falls back to array position against variants when names do not say", () => {
    const named = (n: string) => file(`ws:///${home}/${n}`, n);
    const manifest = buildResultsManifest(
      submission({
        outputs: {
          frequency_csvs: [named("one.csv"), named("two.csv")],
          energy_summary_csvs: [named("three.csv"), named("four.csv")],
          energy_samples_csvs: [named("five.csv"), named("six.csv")],
        },
      }),
    );
    expect(manifest.problems).toEqual([]);
    expect(manifest.branches[0].frequency?.basename).toBe("one.csv");
    expect(manifest.branches[1].energySummary?.basename).toBe("four.csv");
    expect(manifest.branches[1].energySamples?.basename).toBe("six.csv");
  });

  it("matches by the end of the name when the prefix is not the sample (a renamed label)", () => {
    // labels.sample was renamed after submission, so no file starts with it.
    const manifest = buildResultsManifest(
      submission({
        labels: { sample: "S-renamed" },
        submitted_inputs: { sample: "S", variants: ["esm", "pmpnn", "indes"] },
        outputs: outputsFor(["esm", "indes"], { sample: "S" }),
      }),
    );
    expect(manifest.sample).toBe("S-renamed");
    expect(manifest.problems).toEqual([]);
    expect(
      manifest.branches.map((branch) => [
        branch.branch,
        branch.frequency?.basename ?? null,
        branch.energySummary?.basename ?? null,
        branch.energySamples?.basename ?? null,
      ]),
    ).toEqual([
      [
        "esm",
        "S_esm_frequency.csv",
        "S_esm_energy_delta_by_mutation.csv",
        "S_esm_energy_delta_samples.csv",
      ],
      // ProteinMPNN produced nothing: it must not be handed the indes files.
      ["pmpnn", null, null, null],
      [
        "indes",
        "S_indes_frequency.csv",
        "S_indes_energy_delta_by_mutation.csv",
        "S_indes_energy_delta_samples.csv",
      ],
    ]);
  });

  it("matches a bare branch name with no prefix at all", () => {
    const named = (n: string) => file(`ws:///${home}/${n}`, n);
    const manifest = buildResultsManifest(
      submission({
        submitted_inputs: { sample: "3ft7", variants: ["esm", "pmpnn"] },
        outputs: {
          frequency_csvs: [named("pmpnn_frequency.csv")],
          energy_summary_csvs: [named("pmpnn_energy_delta_by_mutation.csv")],
          energy_samples_csvs: [named("pmpnn_energy_delta_samples.csv")],
        },
      }),
    );
    expect(manifest.problems).toEqual([]);
    expect(manifest.branches[0].frequency).toBeNull();
    expect(manifest.branches[1].frequency?.basename).toBe(
      "pmpnn_frequency.csv",
    );
  });

  it("says so when an unnamed file's position is a branch a named file already holds, instead of dropping it", () => {
    const named = (n: string) => file(`ws:///${home}/${n}`, n);
    const manifest = buildResultsManifest(
      submission({
        outputs: {
          ...outputsFor(["esm", "pmpnn"]),
          frequency_csvs: [named("s_pmpnn_frequency.csv"), named("x.csv")],
        },
      }),
    );

    expect(manifest.problems).toEqual([
      "Required output `frequency_csvs` lists s_pmpnn_frequency.csv and x.csv for the same design method (ProteinMPNN), so the files cannot be matched to design branches.",
    ]);
    // The named file keeps its branch; ESM has no frequency file.
    expect(manifest.branches.map((branch) => branch.frequency?.basename ?? null)).toEqual([
      null,
      "s_pmpnn_frequency.csv",
    ]);
  });

  it("says so when two files are named for the same branch, and keeps the first", () => {
    const named = (n: string) => file(`ws:///${home}/${n}`, n);
    const manifest = buildResultsManifest(
      submission({
        outputs: {
          ...outputsFor(["esm", "pmpnn"]),
          frequency_csvs: [
            named("3ft7_esm_frequency.csv"),
            named("old_esm_frequency.csv"),
          ],
        },
      }),
    );

    expect(manifest.problems).toEqual([
      "Required output `frequency_csvs` lists 3ft7_esm_frequency.csv and old_esm_frequency.csv for the same design method (ESM), so the files cannot be matched to design branches.",
    ]);
    expect(manifest.branches[0].frequency?.basename).toBe("3ft7_esm_frequency.csv");
  });

  it("does not add a collision problem for a file that was not delivered (its own problem says so)", () => {
    const manifest = buildResultsManifest(
      submission({
        outputs: {
          ...outputsFor(["esm", "pmpnn"]),
          frequency_csvs: [
            file(`ws:///${home}/3ft7_esm_frequency.csv`, "3ft7_esm_frequency.csv"),
            file("file:///scout/old_esm_frequency.csv", "old_esm_frequency.csv"),
          ],
        },
      }),
    );

    expect(manifest.problems).toEqual([
      "old_esm_frequency.csv has not been delivered to the workspace yet",
    ]);
  });

  it("does not guess by position when the list is shorter than variants and a name does not say its branch", () => {
    const named = (n: string) => file(`ws:///${home}/${n}`, n);
    const manifest = buildResultsManifest(
      submission({
        submitted_inputs: {
          sample: "3ft7",
          variants: ["esm", "pmpnn", "indes"],
        },
        outputs: {
          frequency_csvs: [named("3ft7_esm_frequency.csv"), named("two.csv")],
          energy_summary_csvs: [
            named("3ft7_esm_energy_delta_by_mutation.csv"),
            named("3ft7_indes_energy_delta_by_mutation.csv"),
          ],
          energy_samples_csvs: [
            named("3ft7_esm_energy_delta_samples.csv"),
            named("3ft7_indes_energy_delta_samples.csv"),
          ],
        },
      }),
    );
    expect(manifest.problems).toEqual([
      "Required output `frequency_csvs` lists 2 files for 3 design methods, and two.csv is not named after its method, so the files cannot be matched to design branches.",
    ]);
    // The unnamed file went nowhere, least of all to ProteinMPNN by position.
    expect(manifest.branches.map((branch) => branch.frequency?.basename ?? null)).toEqual([
      "3ft7_esm_frequency.csv",
      null,
      null,
    ]);
  });

  it("uses the last path segment when there is no basename", () => {
    const manifest = buildResultsManifest(
      submission({
        outputs: {
          frequency_csvs: [file(`ws:///${home}/3ft7_esm_frequency.csv`)],
          energy_summary_csvs: [
            file(`ws:///${home}/3ft7_esm_energy_delta_by_mutation.csv`),
          ],
          energy_samples_csvs: [
            file(`ws:///${home}/3ft7_esm_energy_delta_samples.csv`),
          ],
        },
      }),
    );
    expect(manifest.branches[0].branch).toBe("esm");
    expect(manifest.branches[0].frequency?.basename).toBe(
      "3ft7_esm_frequency.csv",
    );
  });

  it("keeps a variant with no file in branches, with null files", () => {
    const manifest = buildResultsManifest(
      submission({
        submitted_inputs: {
          sample: "3ft7",
          variants: ["esm", "pmpnn", "indes"],
        },
        outputs: outputsFor(["esm", "pmpnn"]),
      }),
    );
    expect(manifest.problems).toEqual([]);
    expect(manifest.branches.map((branch) => branch.branch)).toEqual([
      "esm",
      "pmpnn",
      "indes",
    ]);
    expect(manifest.branches[2]).toEqual({
      branch: "indes",
      frequency: null,
      energySummary: null,
      energySamples: null,
    });
  });

  it("ignores output files for a method that was not submitted", () => {
    const manifest = buildResultsManifest(
      submission({
        submitted_inputs: { sample: "3ft7", variants: ["esm"] },
        outputs: outputsFor(["esm", "pmpnn"]),
      }),
    );
    expect(manifest.branches.map((branch) => branch.branch)).toEqual(["esm"]);
  });

  it("does not let a file of an unsubmitted method take a submitted method's place", () => {
    const manifest = buildResultsManifest(
      submission({
        submitted_inputs: { sample: "3ft7", variants: ["esm"] },
        outputs: outputsFor(["pmpnn", "esm"]),
      }),
    );
    expect(manifest.problems).toEqual([]);
    expect(manifest.branches).toHaveLength(1);
    expect(manifest.branches[0].frequency?.basename).toBe(
      "3ft7_esm_frequency.csv",
    );
    expect(manifest.branches[0].energySamples?.basename).toBe(
      "3ft7_esm_energy_delta_samples.csv",
    );
  });

  it("takes the first file when two claim the same branch", () => {
    const manifest = buildResultsManifest(
      submission({
        submitted_inputs: { sample: "3ft7", variants: ["esm"] },
        outputs: withOutputs({
          frequency_csvs: [
            file(
              `ws:///${home}/3ft7_esm_frequency.csv`,
              "3ft7_esm_frequency.csv",
            ),
            file(
              `ws:///${home}/other/3ft7_esm_frequency.csv`,
              "3ft7_esm_frequency.csv",
            ),
          ],
        }).outputs,
      }),
    );
    expect(manifest.branches[0].frequency?.path).toBe(
      `/${home}/3ft7_esm_frequency.csv`,
    );
  });
});

describe("buildResultsManifest: variants, chain, sample and folder", () => {
  it("reads variants from submitted_inputs, then inputs, then the default order", () => {
    expect(
      buildResultsManifest(
        submission({
          submitted_inputs: { variants: ["indes", "esm"] },
          inputs: { variants: ["pmpnn"] },
        }),
      ).variants,
    ).toEqual(["indes", "esm"]);
    expect(
      buildResultsManifest(
        submission({ submitted_inputs: {}, inputs: { variants: ["pmpnn"] } }),
      ).variants,
    ).toEqual(["pmpnn"]);
    expect(
      buildResultsManifest(submission({ submitted_inputs: {}, inputs: {} }))
        .variants,
    ).toEqual(["esm", "pmpnn", "indes"]);
  });

  it("drops unknown and repeated variants, keeping the rest in order", () => {
    expect(
      buildResultsManifest(
        submission({
          submitted_inputs: { variants: ["pmpnn", "bogus", "pmpnn", 3, "esm"] },
        }),
      ).variants,
    ).toEqual(["pmpnn", "esm"]);
  });

  it("falls through when variants is not a usable list", () => {
    expect(
      buildResultsManifest(
        submission({
          submitted_inputs: { variants: "esm" },
          inputs: { variants: ["bogus"] },
        }),
      ).variants,
    ).toEqual(["esm", "pmpnn", "indes"]);
  });

  it("reads the chain from submitted_inputs, defaulting to A", () => {
    expect(
      buildResultsManifest(submission({ submitted_inputs: { chain: "B" } }))
        .chain,
    ).toBe("B");
    expect(
      buildResultsManifest(submission({ submitted_inputs: {} })).chain,
    ).toBe("A");
  });

  it("reads the sample from labels, then inputs, then submitted_inputs", () => {
    expect(
      buildResultsManifest(submission({ labels: { sample: "L" } })).sample,
    ).toBe("L");
    expect(
      buildResultsManifest(submission({ labels: {}, inputs: { sample: "I" } }))
        .sample,
    ).toBe("I");
    expect(
      buildResultsManifest(
        submission({
          labels: {},
          inputs: {},
          submitted_inputs: { sample: "S" },
        }),
      ).sample,
    ).toBe("S");
    expect(
      buildResultsManifest(
        submission({ labels: {}, inputs: {}, submitted_inputs: {} }),
      ).sample,
    ).toBeNull();
  });

  it("normalises a two-slash output destination", () => {
    expect(
      buildResultsManifest(
        submission({ output_destination: "ws://e2e@bvbrc/home/out" }),
      ).folderPath,
    ).toBe("/e2e@bvbrc/home/out");
  });

  it("has no folder for a destination that is not ws://", () => {
    expect(
      buildResultsManifest(
        submission({ output_destination: "file:///scout/x" }),
      ).folderPath,
    ).toBeNull();
    expect(
      buildResultsManifest(submission({ output_destination: 5 })).folderPath,
    ).toBeNull();
  });
});

describe("buildResultsManifest: structure", () => {
  const delivered = (name: string, root = `ws:///${home}`): Json =>
    file(`${root}/${name}`, name);

  it("falls back to the relaxed structure output when there is no submitted structure", () => {
    const manifest = buildResultsManifest(
      submission({
        submitted_inputs: { sample: "3ft7", variants: ["esm", "pmpnn"] },
        outputs: withOutputs({
          relaxed_structure: delivered("relax_3ft7_0001.pdb"),
          cleaned_structure: delivered("3ft7_clean.pdb"),
        }).outputs,
      }),
    );
    expect(manifest.structure).toEqual({
      path: `/${home}/relax_3ft7_0001.pdb`,
      source: "output",
    });
  });

  it("prefers relaxed, then cleaned, then renamed", () => {
    const base = {
      submitted_inputs: { sample: "3ft7", variants: ["esm", "pmpnn"] },
    };
    const pick = (patch: Json) =>
      buildResultsManifest(
        submission({ ...base, outputs: withOutputs(patch).outputs }),
      ).structure?.path;
    expect(
      pick({
        cleaned_structure: delivered("c.pdb"),
        renamed_structure: delivered("r.pdb"),
      }),
    ).toBe(`/${home}/c.pdb`);
    expect(pick({ renamed_structure: delivered("r.ent") })).toBe(
      `/${home}/r.ent`,
    );
  });

  it("takes the first element when an output structure is an array", () => {
    const manifest = buildResultsManifest(
      submission({
        submitted_inputs: { sample: "3ft7", variants: ["esm", "pmpnn"] },
        outputs: withOutputs({
          relaxed_structure: [delivered("first.pdb"), delivered("second.pdb")],
        }).outputs,
      }),
    );
    expect(manifest.structure?.path).toBe(`/${home}/first.pdb`);
  });

  it("ignores a non-PDB output structure", () => {
    const manifest = buildResultsManifest(
      submission({
        submitted_inputs: { sample: "3ft7", variants: ["esm", "pmpnn"] },
        outputs: withOutputs({
          relaxed_structure: delivered("x.weights"),
          cleaned_structure: delivered("c.pdb"),
        }).outputs,
      }),
    );
    expect(manifest.structure?.path).toBe(`/${home}/c.pdb`);
  });

  it("has no structure when nothing readable exists", () => {
    const base = {
      submitted_inputs: { sample: "3ft7", variants: ["esm", "pmpnn"] },
    };
    expect(
      buildResultsManifest(
        submission({
          ...base,
          outputs: withOutputs({ relaxed_structure: delivered("x.weights") })
            .outputs,
        }),
      ).structure,
    ).toBeNull();
    // file:// is not readable from the browser.
    expect(
      buildResultsManifest(
        submission({
          ...base,
          outputs: withOutputs({
            relaxed_structure: delivered("x.pdb", "file:///scout/gowe"),
          }).outputs,
        }),
      ).structure,
    ).toBeNull();
  });

  it("never reads inputs.structure, which GoWe rewrites to a staging path", () => {
    const manifest = buildResultsManifest(
      submission({
        submitted_inputs: { sample: "3ft7", variants: ["esm", "pmpnn"] },
        inputs: {
          sample: "3ft7",
          structure: file(
            "ws:///e2e@bvbrc/home/in/looks-delivered.pdb",
            "looks-delivered.pdb",
          ),
        },
      }),
    );
    expect(manifest.structure).toBeNull();
  });

  it("falls back to an output when the submitted structure is not a PDB file, as it does for an output", () => {
    const submittedAs = (name: string) =>
      buildResultsManifest(
        submission({
          submitted_inputs: {
            sample: "3ft7",
            variants: ["esm", "pmpnn"],
            structure: file(`ws:///e2e@bvbrc/home/in/${name}`, name),
          },
          outputs: withOutputs({ relaxed_structure: delivered("r.pdb") })
            .outputs,
        }),
      ).structure;
    const fallback = { path: `/${home}/r.pdb`, source: "output" };

    expect(submittedAs("3ft7.cif")).toEqual(fallback);
    expect(submittedAs("notes.txt")).toEqual(fallback);
    expect(submittedAs("3ft7.pdb")).toEqual({
      path: "/e2e@bvbrc/home/in/3ft7.pdb",
      source: "input",
    });
    expect(submittedAs("3FT7.ENT")).toEqual({
      path: "/e2e@bvbrc/home/in/3FT7.ENT",
      source: "input",
    });
  });

  it("has no structure when the submitted file is not a PDB and no output is", () => {
    const manifest = buildResultsManifest(
      submission({
        submitted_inputs: {
          sample: "3ft7",
          variants: ["esm", "pmpnn"],
          structure: file("ws:///e2e@bvbrc/home/in/3ft7.cif", "3ft7.cif"),
        },
      }),
    );
    expect(manifest.structure).toBeNull();
  });

  it("falls back to an output when the submitted structure is not a ws:// path", () => {
    const manifest = buildResultsManifest(
      submission({
        submitted_inputs: {
          sample: "3ft7",
          variants: ["esm", "pmpnn"],
          structure: file("file:///data/3ft7.pdb", "3ft7.pdb"),
        },
        outputs: withOutputs({ relaxed_structure: delivered("r.pdb") }).outputs,
      }),
    );
    expect(manifest.structure).toEqual({
      path: `/${home}/r.pdb`,
      source: "output",
    });
  });
});

describe("buildResultsManifest: parameters", () => {
  const parametersOf = (submitted: Json) =>
    buildResultsManifest(submission({ submitted_inputs: submitted }))
      .parameters;

  it("keeps strings, numbers and booleans, in the order given", () => {
    expect(
      parametersOf({
        iterations: 200,
        control_mode: "once_per_run",
        use_gpu: false,
      }),
    ).toEqual([
      { label: "Iterations", value: "200" },
      { label: "Control mode", value: "once_per_run" },
      { label: "Use gpu", value: "false" },
    ]);
  });

  it("joins an array of scalars with a comma", () => {
    expect(
      parametersOf({ variants: ["esm", "pmpnn"], seeds: [1, 2, 3] }),
    ).toEqual([
      { label: "Variants", value: "esm, pmpnn" },
      { label: "Seeds", value: "1, 2, 3" },
    ]);
  });

  it("leaves out objects, files, nulls, empty values and arrays of objects", () => {
    expect(
      parametersOf({
        structure: file("ws:///a/b.pdb", "b.pdb"),
        nothing: null,
        blank: "",
        empty_list: [],
        mixed: [1, { a: 1 }],
        nested: { a: 1 },
        fine: 1,
      }),
    ).toEqual([{ label: "Fine", value: "1" }]);
  });

  it("leaves out numbers that are not finite", () => {
    expect(parametersOf({ ok: 1, bad: Number.NaN })).toEqual([
      { label: "Ok", value: "1" },
    ]);
  });

  it("is empty without submitted_inputs", () => {
    expect(
      buildResultsManifest(without(submission(), "submitted_inputs"))
        .parameters,
    ).toEqual([]);
  });
});

describe("buildResultsManifest never throws", () => {
  it.each([
    ["undefined", undefined],
    ["null", null],
    ["a number", 42],
    ["a string", "sub"],
    ["an array", []],
    ["an empty object", {}],
  ])("returns a manifest with a problem for %s", (_label, raw) => {
    const manifest = buildResultsManifest(raw);
    expect(manifest.problems.length).toBeGreaterThan(0);
    expect(manifest.branches.every((branch) => branch.frequency === null)).toBe(
      true,
    );
    expect(manifest.structure).toBeNull();
    expect(manifest.variants).toEqual(["esm", "pmpnn", "indes"]);
    expect(manifest.chain).toBe("A");
  });

  it("copes with hostile nesting", () => {
    const manifest = buildResultsManifest({
      id: 7,
      state: ["COMPLETED"],
      labels: 5,
      inputs: "x",
      submitted_inputs: [1],
      output_destination: {},
      outputs: {
        frequency_csvs: [[], {}, 1, null],
        energy_summary_csvs: {},
        energy_samples_csvs: "a",
      },
    });
    expect(manifest.submissionId).toBe("");
    expect(manifest.problems.length).toBeGreaterThan(0);
  });
});
