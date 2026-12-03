import {
  assembleBranch,
  type ResultFileField,
  type ResultFileRead,
} from "../branch";
import { joinBranch } from "../join";
import type { ResultFile } from "../types";

import { fixtureName, readBranchFixture } from "./fixtures";

vi.mock("../join", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../join")>();
  return { ...actual, joinBranch: vi.fn(actual.joinBranch) };
});

type Reads = Record<ResultFileField, ResultFileRead>;

const fixtureKinds = {
  frequency: "frequency",
  energySummary: "summary",
  energySamples: "samples",
} as const;

function fileOf(field: ResultFileField): ResultFile {
  const basename = fixtureName("esm", fixtureKinds[field]);
  return {
    path: `/u@bvbrc/home/Vaxpipe/3ft7/${basename}`,
    basename,
    sizeBytes: 100,
  };
}

function loaded(field: ResultFileField, text: string): ResultFileRead {
  return { file: fileOf(field), status: "ready", text };
}

function esmReads(): Reads {
  return {
    frequency: loaded("frequency", readBranchFixture("esm", "frequency")),
    energySummary: loaded("energySummary", readBranchFixture("esm", "summary")),
    energySamples: loaded("energySamples", readBranchFixture("esm", "samples")),
  };
}

const pending = (field: ResultFileField): ResultFileRead => ({
  file: fileOf(field),
  status: "loading",
});

const failed = (field: ResultFileField, error: unknown): ResultFileRead => ({
  file: fileOf(field),
  status: "error",
  error,
});

const missing: ResultFileRead = { file: null };

describe("assembleBranch", () => {
  it("joins the three files of a branch into mutation rows", () => {
    const result = assembleBranch("esm", esmReads());

    expect(result).toMatchObject({
      branch: "esm",
      status: "ready",
      quartilesRecomputed: true,
      error: null,
    });
    expect(result.rows).toHaveLength(20);
    expect(result.rows[0]).toMatchObject({
      rank: 1,
      label: "N2K",
      count: 50,
      boxSource: "recomputed",
    });
    expect(result.rows[0]?.energy).not.toBeNull();
  });

  it("is loading while any of its files is still being read", () => {
    const reads = esmReads();
    reads.energySamples = pending("energySamples");

    expect(assembleBranch("esm", reads)).toEqual({
      branch: "esm",
      status: "loading",
      rows: [],
      quartilesRecomputed: false,
      error: null,
    });
  });

  it("is a fetch error naming the file and keeping the real message", () => {
    const reads = esmReads();
    reads.energySummary = failed(
      "energySummary",
      new Error("Failed to fetch file content from storage"),
    );

    const result = assembleBranch("esm", reads);

    expect(result.status).toBe("fetch-error");
    expect(result.error).toBe(
      "3ft7_esm_energy_delta_by_mutation.csv: Failed to fetch file content from storage",
    );
    expect(result.rows).toEqual([]);
  });

  it("does not repeat a file name the message already starts with", () => {
    const reads = esmReads();
    reads.frequency = failed(
      "frequency",
      new Error(
        "3ft7_esm_frequency.csv was not loaded in full (read 10 of 100 bytes)",
      ),
    );

    expect(assembleBranch("esm", reads).error).toBe(
      "3ft7_esm_frequency.csv was not loaded in full (read 10 of 100 bytes)",
    );
  });

  it("reports every file that failed, and an error without a message by its file", () => {
    const reads = esmReads();
    reads.frequency = failed("frequency", new Error("storage is down"));
    reads.energySamples = failed("energySamples", "not an Error");

    expect(assembleBranch("esm", reads).error).toBe(
      "3ft7_esm_frequency.csv: storage is down; " +
        "3ft7_esm_energy_delta_samples.csv: The file could not be read.",
    );
  });

  it("shows a fetch error before the files that are still loading", () => {
    const reads = esmReads();
    reads.frequency = failed("frequency", new Error("storage is down"));
    reads.energySamples = pending("energySamples");

    expect(assembleBranch("esm", reads).status).toBe("fetch-error");
  });

  it("is invalid, with the parser's message, for a malformed file", () => {
    const reads = esmReads();
    reads.frequency = loaded("frequency", "Position,WildType\n1,A\n");

    const result = assembleBranch("esm", reads);

    expect(result.status).toBe("invalid");
    expect(result.error).toContain("3ft7_esm_frequency.csv is missing required");
    expect(result.error).toContain("Mutation, Count");
    expect(result.rows).toEqual([]);
    expect(result.quartilesRecomputed).toBe(false);
  });

  it("is invalid for a file with only a header", () => {
    const reads = esmReads();
    reads.energySamples = loaded(
      "energySamples",
      "mutation_index,mutation,struct,delta\n",
    );

    const result = assembleBranch("esm", reads);

    expect(result.status).toBe("invalid");
    expect(result.error).toContain("has a header but no data rows");
  });

  it("is invalid, not a crash, when the join fails for a reason of its own", () => {
    vi.mocked(joinBranch).mockImplementationOnce(() => {
      throw new Error("rows do not line up");
    });

    const result = assembleBranch("esm", esmReads());

    expect(result).toMatchObject({
      status: "invalid",
      error: "rows do not line up",
      rows: [],
    });
  });

  it.each<[ResultFileField, string]>([
    ["frequency", "its frequency file"],
    ["energySummary", "its energy summary file"],
    ["energySamples", "its energy samples file"],
  ])(
    "is not produced when it has no %s file, and says which is missing",
    (field, wording) => {
      const reads = esmReads();
      reads[field] = missing;

      const result = assembleBranch("esm", reads);

      expect(result).toMatchObject({
        branch: "esm",
        status: "not-produced",
        rows: [],
        quartilesRecomputed: false,
      });
      expect(result.error).toBe(`ESM did not deliver ${wording}.`);
    },
  );

  it("is not produced, whatever else failed, when files are missing", () => {
    const reads = esmReads();
    reads.energySummary = missing;
    reads.energySamples = missing;
    reads.frequency = failed("frequency", new Error("storage is down"));

    const result = assembleBranch("pmpnn", reads);

    expect(result.status).toBe("not-produced");
    expect(result.error).toBe(
      "ProteinMPNN did not deliver its energy summary and energy samples files.",
    );
  });
});
