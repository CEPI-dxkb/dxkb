import type { JobListItem } from "@/types/workspace";
import {
  humanizeKey,
  isStructured,
  nonEmpty,
  otherTaskFields,
  outputFolderOf,
  ownerOf,
  readableParameters,
  resourceRequest,
  schedulerRows,
  timeFieldText,
  workspaceHref,
} from "../job-details";

/** The `_preflight` a real BLAST job carried. */
const realPreflight = {
  runtime: 7200,
  policy_data: { constraint: "sim" },
  storage: 0,
  memory: "32G",
  cpu: 8,
  is_control_task: 0,
};

function task(overrides: Partial<JobListItem> = {}): JobListItem {
  return {
    id: "1",
    app: "Homology",
    status: "completed",
    submit_time: "2026-11-30T22:56:05Z",
    owner: "",
    parameters: {},
    ...overrides,
  };
}

/** A task with fields beyond `JobListItem`'s, as the job service attaches them. */
function taskWith(
  extras: Record<string, unknown>,
  overrides: Partial<JobListItem> = {},
): JobListItem {
  return Object.assign(task(overrides), extras);
}

describe("humanizeKey", () => {
  it("reads snake, kebab, camel and upper case keys as words", () => {
    expect(humanizeKey("output_file")).toBe("Output file");
    expect(humanizeKey("OUTPUT_FILE")).toBe("Output file");
    expect(humanizeKey("outputFile")).toBe("Output file");
    expect(humanizeKey("input-type")).toBe("Input type");
  });

  it("spells known acronyms in capitals wherever they appear", () => {
    expect(humanizeKey("db_type")).toBe("DB type");
    expect(humanizeKey("blast_evalue_cutoff")).toBe("BLAST E-value cutoff");
    expect(humanizeKey("genome_ids")).toBe("Genome IDs");
    expect(humanizeKey("fasta_url")).toBe("FASTA URL");
  });

  it("splits a number off the word before it, and keeps a key of only separators as it is", () => {
    expect(humanizeKey("read1")).toBe("Read 1");
    expect(humanizeKey("__")).toBe("__");
  });
});

describe("isStructured", () => {
  it("is true for lists and objects, false for scalars and null", () => {
    expect(isStructured([])).toBe(true);
    expect(isStructured({ a: 1 })).toBe(true);
    expect(isStructured("a")).toBe(false);
    expect(isStructured(null)).toBe(false);
  });
});

describe("workspaceHref", () => {
  it("links a workspace path to its workspace page, encoding each segment", () => {
    expect(
      workspaceHref("/chrescobar@bvbrc/home/Feature Groups/TetM Haemophilus"),
    ).toBe("/workspace/chrescobar@bvbrc/home/Feature%20Groups/TetM%20Haemophilus");
  });

  it("leaves other text alone", () => {
    expect(workspaceHref("blastp")).toBeUndefined();
    expect(workspaceHref("/usr/local/bin")).toBeUndefined();
    expect(workspaceHref("user@bvbrc/home")).toBeUndefined();
  });
});

describe("nonEmpty", () => {
  it("trims text and turns blank text and non-strings into undefined", () => {
    expect(nonEmpty("  a ")).toBe("a");
    expect(nonEmpty("   ")).toBeUndefined();
    expect(nonEmpty(3)).toBeUndefined();
  });
});

describe("ownerOf", () => {
  it("is the task's owner when it has one", () => {
    expect(ownerOf(task({ owner: "someone@bvbrc" }))).toBe("someone@bvbrc");
  });

  it("falls back to the user folder of the task's output path", () => {
    expect(
      ownerOf(task({ output_path: "/chrescobar@bvbrc/home/Services/Genomics/BLAST" })),
    ).toBe("chrescobar@bvbrc");
  });

  it("falls back to the submitted output_path parameter", () => {
    expect(
      ownerOf(task({ owner: "  ", parameters: { output_path: "/u@patricbrc.org/home" } })),
    ).toBe("u@patricbrc.org");
  });

  it("is undefined with neither an owner nor an output path", () => {
    expect(ownerOf(task())).toBeUndefined();
  });
});

describe("outputFolderOf", () => {
  it("joins the output path and name, prefers the task's own fields, and is the path alone without a name", () => {
    expect(
      outputFolderOf(task({ parameters: { output_path: "/u@b/home", output_file: "run" } })),
    ).toBe("/u@b/home/run");
    expect(
      outputFolderOf(
        task({
          output_path: "/u@b/elsewhere",
          output_file: "named",
          parameters: { output_path: "/u@b/home", output_file: "run" },
        }),
      ),
    ).toBe("/u@b/elsewhere/named");
    expect(outputFolderOf(task({ output_path: "/u@b/home" }))).toBe("/u@b/home");
    expect(outputFolderOf(task())).toBe("");
  });
});

describe("resourceRequest", () => {
  it("reads CPU cores, memory and the time limit from _preflight", () => {
    expect(
      resourceRequest(task({ parameters: { _preflight: realPreflight } })),
    ).toEqual({
      tiles: [
        { label: "CPU cores", value: "8" },
        { label: "Memory", value: "32 GB" },
        { label: "Time limit", value: "2h" },
      ],
      limit: 7200,
    });
  });

  it("prefers the task's req_* fields, says one core in the singular and reads a bare memory number as megabytes", () => {
    expect(
      resourceRequest(
        task({
          req_cpu: 1,
          req_memory: "512",
          req_runtime: "3600",
          parameters: { _preflight: realPreflight },
        }),
      ),
    ).toEqual({
      tiles: [
        { label: "CPU core", value: "1" },
        { label: "Memory", value: "512 MB" },
        { label: "Time limit", value: "1h" },
      ],
      limit: 3600,
    });
    expect(
      resourceRequest(task({ parameters: { _preflight: { memory: 2048 } } }))
        .tiles,
    ).toEqual([{ label: "Memory", value: "2048 MB" }]);
    // The unit is written upper case, whatever case the scheduler records it in.
    expect(
      resourceRequest(task({ parameters: { _preflight: { memory: "32gb" } } }))
        .tiles,
    ).toEqual([{ label: "Memory", value: "32 GB" }]);
  });

  it("has no tiles for a job that asked for nothing, or for zero or unreadable values", () => {
    expect(resourceRequest(task())).toEqual({ tiles: [], limit: undefined });
    expect(
      resourceRequest(
        task({ parameters: { _preflight: { cpu: 0, memory: " ", runtime: "x" } } }),
      ),
    ).toEqual({ tiles: [], limit: undefined });
  });
});

describe("schedulerRows", () => {
  it("lists the _preflight fields in plain words and a fixed order, a nested group flattened", () => {
    expect(schedulerRows({ _preflight: realPreflight })).toEqual([
      { key: "runtime", label: "Time limit", value: "2h" },
      { key: "memory", label: "Memory", value: "32 GB" },
      { key: "cpu", label: "CPUs", value: "8" },
      { key: "storage", label: "Storage", value: "None" },
      { key: "policy_data.constraint", label: "Constraint", value: "sim" },
      { key: "is_control_task", label: "Control task", value: "No" },
    ]);
  });

  it("humanizes unknown fields after the known ones and reads their values plainly", () => {
    expect(
      schedulerRows({
        _preflight: {
          queue_name: "fast",
          is_urgent: true,
          retries: 2,
          tags: ["a"],
          is_flagged: "1",
          storage: "10G",
          runtime: "about an hour",
        },
      }),
    ).toEqual([
      { key: "runtime", label: "Time limit", value: "about an hour" },
      { key: "storage", label: "Storage", value: "10 GB" },
      { key: "queue_name", label: "Queue name", value: "fast" },
      { key: "is_urgent", label: "Urgent", value: "Yes" },
      { key: "retries", label: "Retries", value: "2" },
      { key: "tags", label: "Tags", value: '["a"]' },
      { key: "is_flagged", label: "Flagged", value: "Yes" },
    ]);
  });

  it("leaves out fields with nothing in them, and is undefined without a _preflight or with nothing to show", () => {
    expect(
      schedulerRows({ _preflight: { constraint: "", note: null, cpu: 4 } }),
    ).toEqual([{ key: "cpu", label: "CPUs", value: "4" }]);
    expect(schedulerRows({})).toBeUndefined();
    expect(schedulerRows({ _preflight: "not an object" })).toBeUndefined();
    expect(schedulerRows({ _preflight: { note: "" } })).toBeUndefined();
  });

  it("leaves out an empty list or object, top-level or in a nested group, and keeps non-empty ones", () => {
    expect(
      schedulerRows({
        _preflight: {
          constraint: [],
          reservation: "  ",
          policy_data: { partition: "", nodes: [], extra: {}, qos: ["high"] },
          cpu: 4,
        },
      }),
    ).toEqual([
      { key: "cpu", label: "CPUs", value: "4" },
      { key: "policy_data.qos", label: "Qos", value: '["high"]' },
    ]);
    expect(schedulerRows({ _preflight: { constraint: [] } })).toBeUndefined();
  });

  it("reads a scheduler flag that is neither a number nor a boolean as its text", () => {
    expect(schedulerRows({ _preflight: { is_shared: "maybe" } })).toEqual([
      { key: "is_shared", label: "Shared", value: "maybe" },
    ]);
  });
});

describe("readableParameters", () => {
  it("splits single values from lists and objects in submission order, the _preflight taken out as scheduler rows", () => {
    const result = readableParameters({
      output_file: "run",
      _preflight: realPreflight,
      ids: ["a"],
      evalue: 0.001,
      nothing: null,
      nested: { x: 1 },
    });
    expect(result.settings).toEqual([
      ["output_file", "run"],
      ["evalue", 0.001],
      ["nothing", null],
    ]);
    expect(result.groups).toEqual([
      ["ids", ["a"]],
      ["nested", { x: 1 }],
    ]);
    expect(result.scheduler).toHaveLength(6);
  });

  it("keeps a _preflight with nothing to show as an ordinary entry", () => {
    expect(readableParameters({ _preflight: "raw" })).toEqual({
      settings: [["_preflight", "raw"]],
      groups: [],
      scheduler: undefined,
    });
  });
});

describe("otherTaskFields", () => {
  /** A task whose every known field is filled and drawn by the page. */
  const knownTask = task({
    id: "123",
    owner: "someone@bvbrc",
    start_time: "2026-11-30T22:56:20Z",
    completed_time: "2026-11-30T23:03:53Z",
    elapsed_time: 453,
    output_path: "/u@b/home",
    output_file: "run",
    req_cpu: 8,
    req_memory: "32G",
    req_runtime: "7200",
    parameters: { blast_program: "blastp" },
    app_spec: { id: "Homology", script: "", label: "BLAST", description: "d" },
  });

  it("is empty for a task that has only the fields the page shows", () => {
    expect(otherTaskFields(knownTask)).toEqual([]);
    expect(otherTaskFields(task())).toEqual([]);
  });

  it("keeps an unknown scalar, object and list, in the order the task has them", () => {
    const policy = { constraint: "sim", partition: "gpu" };
    const result = otherTaskFields(
      taskWith({
        hostname: "node-17",
        id_list: ["a", "b"],
        req_policy_data: policy,
        req_is_control_task: 0,
        parent_id: "0",
        archived: false,
      }),
    );

    expect(result).toEqual([
      ["hostname", "node-17"],
      ["id_list", ["a", "b"]],
      ["req_policy_data", policy],
      ["req_is_control_task", 0],
      ["parent_id", "0"],
      ["archived", false],
    ]);
  });

  it("leaves out unset values, blank text, and empty lists and objects, but keeps zero and false", () => {
    const result = otherTaskFields(
      taskWith({
        a: null,
        b: undefined,
        c: "",
        d: "   ",
        e: [],
        f: {},
        g: 0,
        h: false,
        i: "x",
      }),
    );

    expect(result).toEqual([
      ["g", 0],
      ["h", false],
      ["i", "x"],
    ]);
  });

  it("leaves out the fields the page draws, and the service's app_spec", () => {
    const result = otherTaskFields(
      taskWith({ hostname: "node-17" }, knownTask),
    );

    expect(result).toEqual([["hostname", "node-17"]]);
  });

  it("keeps a req_* field the Resources tiles cannot read, and one the tiles do read stays out", () => {
    expect(
      otherTaskFields(
        task({ req_cpu: 0, req_memory: "  ", req_runtime: "soon" }),
      ),
    ).toEqual([
      ["req_cpu", 0],
      ["req_runtime", "soon"],
    ]);
    expect(
      otherTaskFields(task({ req_cpu: 4, req_memory: "garbled", req_runtime: "3600" })),
    ).toEqual([]);
    expect(
      otherTaskFields(
        taskWith(
          { req_memory: 0 },
          { parameters: { _preflight: realPreflight } },
        ),
      ),
    ).toEqual([["req_memory", 0]]);
  });

  it("keeps a time that is not a date, since the Timeline cannot draw it", () => {
    expect(
      otherTaskFields(
        task({ submit_time: "yesterday", start_time: "2026-11-30T22:56:20Z" }),
      ),
    ).toEqual([["submit_time", "yesterday"]]);
  });

  it("keeps an owner and an output that are not text, and an elapsed time that is not a number", () => {
    const result = otherTaskFields(
      taskWith({}, {
        owner: 7 as unknown as string,
        output_path: ["x"] as unknown as string,
        output_file: 3 as unknown as string,
        elapsed_time: "453" as unknown as number,
      }),
    );

    expect(result.map(([key]) => key)).toEqual([
      "owner",
      "output_path",
      "output_file",
      "elapsed_time",
    ]);
  });

  it("does not look into the parameters", () => {
    expect(
      otherTaskFields(task({ parameters: { hostname: "node-17" } })),
    ).toEqual([]);
  });
});

describe("timeFieldText", () => {
  it("writes the date of a *_time string as the page writes dates", () => {
    // No zone on the input, so it is read (and written) in the machine's own zone: the result does not depend on it.
    // Recent ICU puts a narrow no-break space before AM/PM.
    expect(timeFieldText("last_checked_time", "2026-11-30T22:56:20")).toMatch(
      /^11\/30\/26, 10:56\sPM$/,
    );
  });

  it("is undefined for a key that is not a time, or a value that is not a date string", () => {
    expect(timeFieldText("hostname", "2026-11-30T22:56:20Z")).toBeUndefined();
    expect(timeFieldText("last_checked_time", "never")).toBeUndefined();
    expect(timeFieldText("last_checked_time", 1764543380)).toBeUndefined();
  });
});
