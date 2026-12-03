import type { JobListItem } from "@/types/workspace";
import {
  formatDuration,
  formatElapsedSeconds,
  formatServiceName,
  formatTime,
  formatUnixTimestamp,
  getJobResultHref,
  getOutputName,
  getOutputPath,
  jobPageHref,
  runSeconds,
  runTimeText,
  secondsBetween,
  toEpochSeconds,
} from "../formatting";

describe("jobPageHref", () => {
  it("builds the job page path", () => {
    expect(jobPageHref("21474836")).toBe("/jobs/21474836");
  });

  it("escapes the id as one path segment", () => {
    expect(jobPageHref("a/b?c")).toBe("/jobs/a%2Fb%3Fc");
  });

  it("accepts a numeric id, which an untyped JSON payload can carry", () => {
    expect(jobPageHref(21474836)).toBe("/jobs/21474836");
  });
});

describe("formatServiceName", () => {
  it("returns the display name for a known service", () => {
    expect(formatServiceName("Homology")).toBe("BLAST");
    expect(formatServiceName("MetaCATS")).toBe("Meta-CATS");
    expect(formatServiceName("GenomeAssembly2")).toBe("Genome Assembly");
  });

  it("applies regex formatting for an unknown service", () => {
    expect(formatServiceName("SomeNewService")).toBe("Some New Service");
  });

  it('returns "" for an empty string', () => {
    expect(formatServiceName("")).toBe("");
  });
});

describe("getOutputName", () => {
  it("returns output_file when present on the job", () => {
    const job = {
      output_file: "my-results",
      parameters: {},
    } as unknown as JobListItem;

    expect(getOutputName(job)).toBe("my-results");
  });

  it("falls back to parameters.output_file when output_file is absent", () => {
    const job = {
      parameters: { output_file: "param-results" },
    } as unknown as JobListItem;

    expect(getOutputName(job)).toBe("param-results");
  });

  it('returns em-dash "\u2014" when both output_file and parameters.output_file are missing', () => {
    const job = { parameters: {} } as unknown as JobListItem;

    expect(getOutputName(job)).toBe("\u2014");
  });
});

describe("getOutputPath", () => {
  it("returns output_path when present on the job", () => {
    const job = {
      output_path: "/user@bvbrc/home/runs",
      parameters: { output_path: "/user@bvbrc/home/submitted" },
    } as unknown as JobListItem;

    expect(getOutputPath(job)).toBe("/user@bvbrc/home/runs");
  });

  it("falls back to the submitted output_path parameter when the job has none", () => {
    const job = {
      parameters: { output_path: "/user@bvbrc/home/submitted" },
    } as unknown as JobListItem;

    expect(getOutputPath(job)).toBe("/user@bvbrc/home/submitted");
  });

  it('returns "" when the job records no output path', () => {
    const job = { parameters: {} } as unknown as JobListItem;

    expect(getOutputPath(job)).toBe("");
  });

  it('returns "" for a submitted parameter that is not text', () => {
    const job = { parameters: { output_path: 42 } } as unknown as JobListItem;

    expect(getOutputPath(job)).toBe("");
  });
});

describe("toEpochSeconds", () => {
  it("is the timestamp in whole epoch seconds", () => {
    expect(toEpochSeconds("2026-11-25T10:02:05.900Z")).toBe(
      Date.UTC(2026, 10, 25, 10, 2, 5) / 1_000,
    );
  });

  it("is undefined for a missing or unparseable timestamp", () => {
    expect(toEpochSeconds(undefined)).toBeUndefined();
    expect(toEpochSeconds("")).toBeUndefined();
    expect(toEpochSeconds("not a time")).toBeUndefined();
  });
});

describe("formatDuration", () => {
  it("names seconds, minutes and hours, leaving out a zero part", () => {
    expect(formatDuration(0)).toBe("0s");
    expect(formatDuration(15)).toBe("15s");
    expect(formatDuration(120)).toBe("2m");
    expect(formatDuration(453)).toBe("7m 33s");
    expect(formatDuration(7_200)).toBe("2h");
    expect(formatDuration(3_900)).toBe("1h 5m");
  });

  it("drops the seconds once the span reaches an hour, and rounds to whole seconds", () => {
    expect(formatDuration(3_659)).toBe("1h");
    expect(formatDuration(65.4)).toBe("1m 5s");
  });

  it("never goes below zero", () => {
    expect(formatDuration(-5)).toBe("0s");
  });
});

describe("secondsBetween", () => {
  it("is the whole seconds from one timestamp to the other", () => {
    expect(
      secondsBetween("2026-11-30T22:56:05Z", "2026-11-30T22:56:20Z"),
    ).toBe(15);
  });

  it("never goes below zero", () => {
    expect(
      secondsBetween("2026-11-30T22:56:20Z", "2026-11-30T22:56:05Z"),
    ).toBe(0);
  });

  it("is undefined when either timestamp is missing or does not parse", () => {
    expect(secondsBetween(undefined, "2026-11-30T22:56:20Z")).toBeUndefined();
    expect(secondsBetween("2026-11-30T22:56:05Z", "garbage")).toBeUndefined();
  });
});

describe("formatElapsedSeconds", () => {
  it('formats 0 seconds as "0s"', () => {
    expect(formatElapsedSeconds(0)).toBe("0s");
  });

  it('formats 65 seconds as "1m 5s"', () => {
    expect(formatElapsedSeconds(65)).toBe("1m 5s");
  });

  it('returns "\u2014" for a negative number', () => {
    expect(formatElapsedSeconds(-1)).toBe("\u2014");
  });

  it('returns "\u2014" for NaN', () => {
    expect(formatElapsedSeconds(NaN)).toBe("\u2014");
  });

  it('returns "\u2014" for Infinity', () => {
    expect(formatElapsedSeconds(Infinity)).toBe("\u2014");
  });

  it('returns "\u2014" for undefined', () => {
    expect(formatElapsedSeconds(undefined)).toBe("\u2014");
  });
});

describe("formatUnixTimestamp", () => {
  it("matches toLocaleString output for a fixed timestamp", () => {
    expect(formatUnixTimestamp(1700000000)).toBe(
      new Date(1700000000 * 1000).toLocaleString("en-US", {
        month: "numeric",
        day: "numeric",
        year: "2-digit",
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
      }),
    );
  });

  it('returns "Invalid Date" for a finite but out-of-range timestamp', () => {
    expect(formatUnixTimestamp(1e20)).toBe("Invalid Date");
  });

  it('returns "\u2014" for undefined', () => {
    expect(formatUnixTimestamp(undefined)).toBe("\u2014");
  });

  it('returns "\u2014" for NaN', () => {
    expect(formatUnixTimestamp(NaN)).toBe("\u2014");
  });
});

describe("getJobResultHref", () => {
  it("joins output_path and output_file into a workspace URL", () => {
    const job = {
      output_path: "/user@bvbrc/home/My Jobs",
      output_file: "run-1",
      parameters: {},
    } as unknown as JobListItem;

    expect(getJobResultHref(job)).toBe(
      "/workspace/user@bvbrc/home/My%20Jobs/run-1",
    );
  });

  it("returns undefined for a deleted job", () => {
    const job = {
      status: "deleted",
      output_path: "/user@bvbrc/home",
      output_file: "run-1",
      parameters: {},
    } as unknown as JobListItem;

    expect(getJobResultHref(job)).toBeUndefined();
  });

  it("falls back to the submitted parameters", () => {
    const job = {
      parameters: { output_path: "/user@bvbrc/home", output_file: "run-2" },
    } as unknown as JobListItem;

    expect(getJobResultHref(job)).toBe("/workspace/user@bvbrc/home/run-2");
  });

  it("returns undefined when the output location is incomplete", () => {
    const noFile = {
      output_path: "/user@bvbrc/home",
      parameters: {},
    } as unknown as JobListItem;
    const noPath = {
      output_file: "run-3",
      parameters: {},
    } as unknown as JobListItem;

    expect(getJobResultHref(noFile)).toBeUndefined();
    expect(getJobResultHref(noPath)).toBeUndefined();
  });

  it.each(["pending", "queued", "running", "in-progress"] as const)(
    "returns undefined for a %s job, whose result does not exist yet",
    (status) => {
      const job = {
        status,
        output_path: "/user@bvbrc/home",
        output_file: "run-4",
        parameters: {},
      } as unknown as JobListItem;

      expect(getJobResultHref(job)).toBeUndefined();
    },
  );
});

describe("formatTime", () => {
  it("formats a timestamp as the workspace dates are written", () => {
    // No zone on the input, so it is read (and written) in the machine's own zone: the result does not depend on it.
    // Recent ICU puts a narrow no-break space before AM/PM.
    expect(formatTime("2026-11-25T10:05:00")).toMatch(/^11\/25\/26, 10:05\sAM$/);
    expect(formatTime("2026-11-25T22:05:00")).toMatch(/^11\/25\/26, 10:05\sPM$/);
  });

  it('returns "\u2014" when the job has not recorded the time, or recorded one that does not parse', () => {
    expect(formatTime(undefined)).toBe("\u2014");
    expect(formatTime("")).toBe("\u2014");
    // Task fields come from untyped JSON: "Invalid Date" must not reach a job's header or timeline.
    expect(formatTime("not a date")).toBe("\u2014");
  });
});

describe("runTimeText", () => {
  function job(overrides: Partial<JobListItem>): JobListItem {
    return {
      id: "1",
      app: "Homology",
      status: "completed",
      submit_time: "2026-11-25T10:00:00Z",
      owner: "user@bvbrc",
      parameters: {},
      ...overrides,
    };
  }

  it("is the time from start to finish", () => {
    expect(
      runTimeText(
        job({
          start_time: "2026-11-25T10:01:00Z",
          completed_time: "2026-11-25T10:02:05Z",
          elapsed_time: 999,
        }),
      ),
    ).toBe("1m 5s");
  });

  it("never goes below zero when the finish predates the start", () => {
    expect(
      runTimeText(
        job({
          start_time: "2026-11-25T10:02:00Z",
          completed_time: "2026-11-25T10:01:00Z",
        }),
      ),
    ).toBe("0s");
  });

  it("falls back to the task's own elapsed time when a timestamp is missing", () => {
    expect(
      runTimeText(
        job({ start_time: "2026-11-25T10:01:00Z", elapsed_time: 42 }),
      ),
    ).toBe("42s");
    expect(
      runTimeText(job({ completed_time: "2026-11-25T10:02:05Z", elapsed_time: 90 })),
    ).toBe("1m 30s");
  });

  it("falls back when a timestamp does not parse", () => {
    expect(
      runTimeText(
        job({
          start_time: "garbage",
          completed_time: "2026-11-25T10:02:05Z",
          elapsed_time: 7,
        }),
      ),
    ).toBe("7s");
  });

  it('is "\u2014" when the job recorded neither', () => {
    expect(runTimeText(job({}))).toBe("\u2014");
  });

  it("reads the seconds from runSeconds", () => {
    expect(
      runSeconds(
        job({
          start_time: "2026-11-30T22:56:20Z",
          completed_time: "2026-11-30T23:03:53Z",
        }),
      ),
    ).toBe(453);
    expect(runSeconds(job({ elapsed_time: 12 }))).toBe(12);
    expect(runSeconds(job({}))).toBeUndefined();
  });
});
