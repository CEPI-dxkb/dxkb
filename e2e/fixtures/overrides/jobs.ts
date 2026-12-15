import type { JsonOverride } from "../../mocks/backends";
import type { JobStatus } from "@/types/workspace";
import {
  isJobStatusGroup,
  rawStatusesFor,
  type JobStatusGroup,
} from "@/lib/jobs/status-groups";
// The trimmed copy of a real BLAST run (2 queries x 3 hits) that the parser's unit tests read, so the e2e result
// view renders the same real output rather than a hand-made one. `blastSample` and `blastSubjectDetails` below
// hard-code ids and values from this file: change them together with it.
import blastOutSample from "@/lib/blast/__tests__/fixtures/blast-out.sample.json" with { type: "json" };

/**
 * A task as `GET /api/services/app-service/jobs/<id>` answers it and the jobs list shows it (`JobListItem`), so the
 * same object serves the list rows and the job page (`/jobs/<id>`).
 */
export interface MockJob {
  id: string;
  app: string;
  status: JobStatus;
  submit_time: string;
  start_time?: string;
  completed_time?: string;
  owner: string;
  parameters: Record<string, unknown>;
  output_path?: string;
  output_file?: string;
  elapsed_time?: number;
  /**
   * Fields a real task carries beyond the ones the Job details view reads (`mockRealBlastJob` sets them), which the
   * view lists under "Other fields".
   */
  hostname?: string;
  parent_id?: string;
  req_policy_data?: Record<string, unknown>;
  req_is_control_task?: number;
  last_checked_time?: string;
}

export const mockJobs: MockJob[] = [
  {
    id: "job-001",
    app: "GenomeAssembly",
    status: "completed",
    submit_time: "2026-04-01T09:55:00Z",
    start_time: "2026-04-01T10:00:00Z",
    owner: "e2e-test-user",
    completed_time: "2026-04-01T10:30:00Z",
    parameters: { paired_end_libs: [{ read1: "r1.fastq", read2: "r2.fastq" }] },
  },
  {
    id: "job-002",
    app: "ProteomeComparison",
    status: "running",
    submit_time: "2026-04-20T11:58:00Z",
    start_time: "2026-04-20T12:00:00Z",
    owner: "e2e-test-user",
    parameters: {},
  },
];

export const mockLifecycleJobs: MockJob[] = [
  {
    id: "job-queued",
    app: "GenomeAssembly2",
    status: "queued",
    submit_time: "2026-04-20T08:00:00Z",
    owner: "e2e-test-user",
    parameters: {},
  },
  {
    id: "job-running",
    app: "GenomeAssembly2",
    status: "running",
    submit_time: "2026-04-20T07:50:00Z",
    start_time: "2026-04-20T07:55:00Z",
    owner: "e2e-test-user",
    parameters: {},
  },
  {
    id: "job-completed",
    app: "GenomeAnnotation",
    status: "completed",
    submit_time: "2026-04-20T06:00:00Z",
    start_time: "2026-04-20T06:05:00Z",
    owner: "e2e-test-user",
    completed_time: "2026-04-20T06:45:00Z",
    parameters: {},
    output_path: "/e2e-test-user@patricbrc.org/home",
    output_file: "annotation-result",
  },
];

function summarizeJobs(jobs: MockJob[]): Record<string, number> {
  const summary: Record<string, number> = {};
  for (const j of jobs) {
    summary[j.status] = (summary[j.status] ?? 0) + 1;
  }
  return summary;
}

function appSummary(jobs: MockJob[]): Record<string, number> {
  const summary: Record<string, number> = {};
  for (const j of jobs) {
    summary[j.app] = (summary[j.app] ?? 0) + 1;
  }
  return summary;
}

/** The Status filter's groups a list request sends; none when it sends none, or anything else. */
function requestedStatuses(body: unknown): JobStatusGroup[] {
  if (typeof body !== "object" || body === null) return [];
  const { statuses } = body as { statuses?: unknown };
  return Array.isArray(statuses)
    ? statuses.filter(
        (status): status is JobStatusGroup =>
          typeof status === "string" && isJobStatusGroup(status),
      )
    : [];
}

function jobsWithStatuses(
  jobs: MockJob[],
  groups: readonly JobStatusGroup[],
): MockJob[] {
  if (groups.length === 0) return jobs;
  const raw = rawStatusesFor(groups);
  return jobs.filter((job) => raw.includes(job.status));
}

interface BuildJobsOverridesOptions {
  jobs?: MockJob[];
  stdoutById?: Record<string, string>;
  stderrById?: Record<string, string>;
  killResponse?: unknown;
  submitResponse?: unknown;
  /** The runs `GET /api/vaxpipe/submissions` answers, which the Jobs page lists beside the jobs. None by default. */
  vaxpipeRuns?: unknown[];
}

export function buildJobsOverrides(
  options: BuildJobsOverridesOptions = {},
): JsonOverride[] {
  const jobs = options.jobs ?? mockJobs;
  const stdoutById = options.stdoutById ?? {};
  const stderrById = options.stderrById ?? {};
  const killResponse = options.killResponse ?? {
    success: true,
    message: "Kill request accepted",
  };

  const overrides: JsonOverride[] = [];

  // The Jobs page also reads the user's Vaxpipe runs from GoWe. A spec that is about those puts
  // `vaxpipeRunsListOverride` before these overrides, which wins.
  overrides.push({
    url: /\/api\/vaxpipe\/submissions(?:\?|$)/,
    method: "GET",
    body: { runs: options.vaxpipeRuns ?? [], hasMore: false },
  });

  // The route answers the Status filter on the server, so the mock filters its rows by the request's
  // `statuses` too, and counts only those.
  overrides.push({
    url: /\/api\/services\/app-service\/jobs\/enumerate-tasks-filtered$/,
    method: "POST",
    body: ({ parsedBody }) => {
      const listed = jobsWithStatuses(jobs, requestedStatuses(parsedBody));
      return { jobs: listed, totalTasks: listed.length };
    },
  });

  overrides.push({
    url: /\/api\/services\/app-service\/jobs\/summary$/,
    method: "POST",
    body: {
      taskSummary: summarizeJobs(jobs),
      appSummary: appSummary(jobs),
    },
  });

  // The header job pill reads task counts from here, not from /summary.
  overrides.push({
    url: /\/api\/services\/app-service\/jobs\/task-summary$/,
    method: "POST",
    body: { summary: summarizeJobs(jobs) },
  });

  for (const job of jobs) {
    overrides.push({
      url: new RegExp(`/api/services/app-service/jobs/${job.id}(?:\\?|$)`),
      method: "GET",
      body: job,
    });
    overrides.push({
      url: new RegExp(`/api/services/app-service/jobs/${job.id}/stdout$`),
      method: "GET",
      body: stdoutById[job.id] ?? "Starting job...\nDone.\n",
    });
    overrides.push({
      url: new RegExp(`/api/services/app-service/jobs/${job.id}/stderr$`),
      method: "GET",
      body: stderrById[job.id] ?? "",
    });
    overrides.push({
      url: new RegExp(`/api/services/app-service/jobs/${job.id}/kill$`),
      method: "POST",
      body: killResponse,
    });
  }

  overrides.push({
    url: /\/api\/services\/app-service\/submit$/,
    method: "POST",
    body:
      options.submitResponse ??
      {
        job: [
          {
            id: "job-new",
            app: "GenomeAssembly2",
            status: "queued",
            submit_time: "2026-04-24T12:00:00Z",
          },
        ],
      },
  });

  return overrides;
}

export const jobsOverrides: JsonOverride[] = buildJobsOverrides({ jobs: mockJobs });

export const jobsListOverrides: JsonOverride[] = buildJobsOverrides({
  jobs: mockLifecycleJobs,
});

export const jobsEmptyOverrides: JsonOverride[] = buildJobsOverrides({ jobs: [] });

/**
 * The header job pill's polls on every signed-in page (task counts and the Vaxpipe runs list), answered empty. A HAR
 * replay lists these before `harOverridesFor(...)`: the recordings predate the pill, and `applyBackendMocks` adds no
 * default answers under a replay.
 */
export const headerJobPillOverrides: JsonOverride[] = [
  {
    url: /\/api\/services\/app-service\/jobs\/task-summary$/,
    method: "POST",
    body: { summary: {} },
  },
  {
    url: /\/api\/vaxpipe\/submissions(?:\?|$)/,
    method: "GET",
    body: { runs: [], hasMore: false },
  },
];

// ---------------------------------------------------------------------------
// BLAST (`Homology`) job page: `/jobs/job-blast`
// ---------------------------------------------------------------------------

export const blastJobId = "job-blast";
const blastOutputPath = "/e2e-test-user@patricbrc.org/home";
const blastOutputFile = "blast-e2e";

/** A finished BLAST job whose results live in `<output_path>/.<output_file>/`. */
export const mockBlastJob: MockJob = {
  id: blastJobId,
  app: "Homology",
  status: "completed",
  submit_time: "2026-04-24T12:00:00Z",
  start_time: "2026-04-24T12:01:00Z",
  completed_time: "2026-04-24T12:04:30Z",
  owner: "e2e-test-user",
  parameters: {
    output_path: blastOutputPath,
    output_file: blastOutputFile,
    blast_program: "blastp",
    db_source: "precomputed_database",
    db_precomputed_database: "bacteria-archaea",
  },
  output_path: blastOutputPath,
  output_file: blastOutputFile,
};

const realBlastOutputPath = "/chrescobar@bvbrc/home/Services/Genomics/BLAST";

/**
 * `mockBlastJob` as a real BLAST task comes back from the job service: an empty `owner` (the Job details view names
 * the owner from the output folder, "chrescobar@bvbrc"), its elapsed time, and the parameters the run was submitted
 * with, among them the scheduler's `_preflight` (8 CPUs, "32G", 7200 s, storage 0, constraint "sim", not a control
 * task). Its output name stays `blast-e2e`, so the Hits view's result-file mocks still answer. It also carries five
 * fields the page reads nowhere else (a hostname, a parent id, the scheduler's `req_policy_data` and
 * `req_is_control_task`, and a `last_checked_time`), which the Job details view lists under "Other fields".
 */
export const mockRealBlastJob: MockJob = {
  ...mockBlastJob,
  submit_time: "2026-11-30T22:56:05Z",
  start_time: "2026-11-30T22:56:20Z",
  completed_time: "2026-11-30T23:03:53Z",
  owner: "",
  elapsed_time: 453,
  output_path: realBlastOutputPath,
  output_file: blastOutputFile,
  hostname: "node-17",
  parent_id: "0",
  req_policy_data: { constraint: "sim", partition: "gpu" },
  req_is_control_task: 0,
  last_checked_time: "2026-11-30T23:03:55Z",
  parameters: {
    output_file: blastOutputFile,
    db_precomputed_database: "bacteria-archaea",
    _preflight: {
      runtime: 7200,
      policy_data: { constraint: "sim" },
      storage: 0,
      memory: "32G",
      cpu: 8,
      is_control_task: 0,
    },
    blast_program: "blastp",
    input_source: "feature_group",
    blast_evalue_cutoff: 0.0001,
    db_source: "precomputed_database",
    output_path: realBlastOutputPath,
    db_type: "faa",
    input_type: "aa",
    blast_max_hits: 10,
    input_feature_group: "/chrescobar@bvbrc/home/Feature Groups/TetM Haemophilus",
  },
};

/**
 * The two queries of `blast-out.sample.json` and the best hit of each (by bit score, as the table's default sort ranks a query's hits).
 * Hard-coded from `src/lib/blast/__tests__/fixtures/blast-out.sample.json`: change both together.
 */
export const blastSample = {
  queries: ["fig|1739254.3.peg.1665", "fig|729.2247.peg.1913"],
  topHit: { queryId: "fig|1739254.3.peg.1665", subjectId: "fig|1033744.3.peg.357" },
  /** Identity of that hit's HSP: 631 of 639 aligned residues. */
  topHitIdentity: "631/639",
} as const;

/**
 * A full `genome_feature` row, as the Data API holds it for a CDS: the fields the page's names lookup selects
 * (`patric_id`, `feature_id`, `genome_id`, `genome_name`, `product`, `gene`, `refseq_locus_tag`) and the rest of
 * what the detail panel's `InfoPanel` reads for one feature (the Features tab's `detailFields`).
 */
export interface BlastSubjectDetail {
  patric_id: string;
  feature_id: string;
  genome_id: string;
  genome_name: string;
  taxon_id: number;
  sequence_id: string;
  accession: string;
  annotation: string;
  feature_type: string;
  refseq_locus_tag: string;
  gene: string;
  product: string;
  start: number;
  end: number;
  strand: "+" | "-";
  na_length: number;
  aa_length: number;
}

/**
 * What the Data API's `genome_feature` holds for the six `fig|` subjects of `blast-out.sample.json` (the ids are
 * hard-coded from `src/lib/blast/__tests__/fixtures/blast-out.sample.json`: change both together). The real job
 * files carry neither product nor genome name (`title` is empty and `blast_out.metadata.json` is `{}`), so these
 * reach the table through the page's `genome_feature` lookup and the detail panel through its member read. Every
 * subject is 639 residues long in the sample, so each feature is a 639-residue CDS (1,920 bases with its stop).
 */
export const blastSubjectDetails: BlastSubjectDetail[] = [
  {
    patric_id: "fig|1033744.3.peg.357",
    feature_id: "PATRIC.1033744.3.E2E01.CDS.357",
    genome_id: "1033744.3",
    genome_name: "E2E fixture genome 1033744.3",
    taxon_id: 1033744,
    sequence_id: "NZ_E2E01000001.1",
    accession: "NZ_E2E01000001",
    annotation: "PATRIC",
    feature_type: "CDS",
    refseq_locus_tag: "E2E_RS01785",
    gene: "glnA",
    product: "Glutamine synthetase type I (EC 6.3.1.2)",
    start: 380450,
    end: 382369,
    strand: "+",
    na_length: 1920,
    aa_length: 639,
  },
  {
    patric_id: "fig|596329.3.peg.454",
    feature_id: "PATRIC.596329.3.E2E01.CDS.454",
    genome_id: "596329.3",
    genome_name: "E2E fixture genome 596329.3",
    taxon_id: 596329,
    sequence_id: "NZ_E2E01000002.1",
    accession: "NZ_E2E01000002",
    annotation: "PATRIC",
    feature_type: "CDS",
    refseq_locus_tag: "E2E_RS02270",
    gene: "glnA",
    product: "Glutamine synthetase type I (EC 6.3.1.2)",
    start: 470120,
    end: 472039,
    strand: "-",
    na_length: 1920,
    aa_length: 639,
  },
  {
    patric_id: "fig|1339252.3.peg.1662",
    feature_id: "PATRIC.1339252.3.E2E01.CDS.1662",
    genome_id: "1339252.3",
    genome_name: "E2E fixture genome 1339252.3",
    taxon_id: 1339252,
    sequence_id: "NZ_E2E01000003.1",
    accession: "NZ_E2E01000003",
    annotation: "PATRIC",
    feature_type: "CDS",
    refseq_locus_tag: "E2E_RS08310",
    gene: "glnA",
    product: "Glutamine synthetase type I (EC 6.3.1.2)",
    start: 1750800,
    end: 1752719,
    strand: "+",
    na_length: 1920,
    aa_length: 639,
  },
  {
    patric_id: "fig|1423722.3.peg.1534",
    feature_id: "PATRIC.1423722.3.E2E01.CDS.1534",
    genome_id: "1423722.3",
    genome_name: "E2E fixture genome 1423722.3",
    taxon_id: 1423722,
    sequence_id: "NZ_E2E01000004.1",
    accession: "NZ_E2E01000004",
    annotation: "PATRIC",
    feature_type: "CDS",
    refseq_locus_tag: "E2E_RS07670",
    gene: "gyrB",
    product: "DNA gyrase subunit B (EC 5.6.2.2)",
    start: 1610310,
    end: 1612229,
    strand: "+",
    na_length: 1920,
    aa_length: 639,
  },
  {
    patric_id: "fig|910314.3.peg.576",
    feature_id: "PATRIC.910314.3.E2E01.CDS.576",
    genome_id: "910314.3",
    genome_name: "E2E fixture genome 910314.3",
    taxon_id: 910314,
    sequence_id: "NZ_E2E01000005.1",
    accession: "NZ_E2E01000005",
    annotation: "PATRIC",
    feature_type: "CDS",
    refseq_locus_tag: "E2E_RS02880",
    gene: "gyrB",
    product: "DNA gyrase subunit B (EC 5.6.2.2)",
    start: 601050,
    end: 602969,
    strand: "-",
    na_length: 1920,
    aa_length: 639,
  },
  {
    patric_id: "fig|883112.3.peg.633",
    feature_id: "PATRIC.883112.3.E2E01.CDS.633",
    genome_id: "883112.3",
    genome_name: "E2E fixture genome 883112.3",
    taxon_id: 883112,
    sequence_id: "NZ_E2E01000006.1",
    accession: "NZ_E2E01000006",
    annotation: "PATRIC",
    feature_type: "CDS",
    refseq_locus_tag: "E2E_RS03165",
    gene: "gyrB",
    product: "DNA gyrase subunit B (EC 5.6.2.2)",
    start: 668700,
    end: 670619,
    strand: "+",
    na_length: 1920,
    aa_length: 639,
  },
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The row with only the named fields (a Data API read answers `select`/`field` and nothing else); all of it without any. */
function pickFields(
  row: BlastSubjectDetail,
  fields: readonly string[],
): Record<string, unknown> {
  if (fields.length === 0) return { ...row };
  return Object.fromEntries(
    Object.entries(row).filter(([name]) => fields.includes(name)),
  );
}

/** A subject id exactly as the member read's query string spells it (`URLSearchParams` writes `|` as `%7C`). */
function queryStringId(id: string): string {
  return encodeURIComponent(id);
}

const blastOutputUrl = new RegExp(
  `/api/workspace/view/.*/\\.${blastOutputFile}/blast_out\\.json$`,
);

/**
 * The result files the BLAST view reads from the no-store view route (`/api/workspace/view/…/.blast-e2e/…`), its
 * `genome_feature` names lookup (an `export` by `patric_id`, answering the `fields` it selects) and the detail
 * panel's member read of one subject (`GET …?operation=member&idField=patric_id`). The member read matches only the
 * six hard-coded subjects, so a read of any other id reaches the strict catch-all and fails loudly. List them ahead
 * of `journeyOverrides`, whose `/api/workspace/view` entry would answer the files with an empty body.
 */
function buildBlastResultOverrides(): JsonOverride[] {
  const knownIds = blastSubjectDetails
    .map((row) => queryStringId(row.patric_id).replaceAll(".", "\\."))
    .join("|");
  return [
    {
      url: blastOutputUrl,
      method: "GET",
      body: () => blastOutSample,
    },
    {
      url: new RegExp(
        `/api/workspace/view/.*/\\.${blastOutputFile}/blast_out\\.metadata\\.json$`,
      ),
      method: "GET",
      // What a real run against a BV-BRC database writes.
      body: {},
    },
    {
      url: /\/api\/data\/genome_feature(?:\?|$)/,
      method: "POST",
      matchBody: (body) =>
        isRecord(body) &&
        body.operation === "export" &&
        typeof body.rql === "string" &&
        body.rql.includes("patric_id"),
      body: ({ parsedBody }) => {
        const rql = isRecord(parsedBody) ? String(parsedBody.rql) : "";
        const fields =
          isRecord(parsedBody) && Array.isArray(parsedBody.fields)
            ? parsedBody.fields.filter(
                (field): field is string => typeof field === "string",
              )
            : [];
        // Only the rows the request names, as the Data API answers an `in(patric_id,(…))` query.
        const rows = blastSubjectDetails
          .filter((row) => decodeURIComponent(rql).includes(row.patric_id))
          .map((row) => pickFields(row, fields));
        return { rows, total: rows.length };
      },
    },
    {
      url: new RegExp(
        `/api/data/genome_feature(?=\\?)(?=[^#]*[?&]operation=member(?:&|$))(?=[^#]*[?&]idField=patric_id(?:&|$))(?=[^#]*[?&]id=(?:${knownIds})(?:&|$))`,
      ),
      method: "GET",
      body: ({ requestUrl }) => {
        const params = new URL(requestUrl).searchParams;
        const row = blastSubjectDetails.find(
          (candidate) => candidate.patric_id === params.get("id"),
        );
        return { row: row ? pickFields(row, params.getAll("field")) : null };
      },
    },
  ];
}

/**
 * The BLAST job's standard output unless a spec passes its own: plain lines around the JSON block of parameters that
 * the job script dumps, so the Logs view's line numbers and fold arrow have something to draw (the block opens on
 * line 3 and ends on line 8). Specs look for its first and last lines; a spec that reads the whole text passes its own.
 */
export const blastDefaultStdout = [
  "Running blastp against bacteria-archaea",
  "Parameters:",
  "{",
  '  "program": "blastp",',
  '  "evalue": 10,',
  '  "databases": ["bacteria-archaea"],',
  '  "masked": true',
  "}",
  "Searching 2 queries",
  "",
].join("\n");

/**
 * A standard output shaped like a real job's parameters dump, which is Python, not JSON (single-quoted strings,
 * `None`, `True`): line 1 opens a block that closes at line 201, and line 7 opens a nested block that closes at line
 * 17 (`  },`), then a plain line and a closing line break. The Logs journey folds both blocks on it and checks that
 * its keys, numbers and strings are colored while the plain line is not.
 */
export const blastPythonDumpStdout = [
  "{",
  ...Array.from({ length: 5 }, (_, i) => `  'k${String(i + 2)}': 'v${String(i + 2)}',`),
  "  'params': {",
  ...Array.from(
    { length: 9 },
    (_, i) => `    'k${String(i + 8)}': ${i % 2 ? "None" : "True"},`,
  ),
  "  },",
  ...Array.from({ length: 183 }, (_, i) => `  'k${String(i + 18)}': ${String(i)},`),
  "}",
  "Searching 2 queries",
  "",
].join("\n");

/**
 * The BLAST job page's mocks: the job (one status per poll, the last one repeated, so `["pending", "pending",
 * "completed"]` completes on the third answer), its logs, its result files and the names lookup.
 */
export function buildBlastJobOverrides({
  statuses = ["completed"],
  stdout = blastDefaultStdout,
  stderr = "",
  job = mockBlastJob,
}: {
  statuses?: JobStatus[];
  stdout?: string;
  stderr?: string;
  /** The task, with id `job-blast`: `mockBlastJob`, or `mockRealBlastJob` for the Job details journeys. */
  job?: MockJob;
} = {}): JsonOverride[] {
  const taskAt = (callIndex: number): MockJob => {
    const status = statuses[Math.min(callIndex, statuses.length - 1)];
    return status === "completed"
      ? job
      : { ...job, status, completed_time: undefined };
  };
  return [
    {
      url: new RegExp(`/api/services/app-service/jobs/${blastJobId}(?:\\?|$)`),
      method: "GET",
      body: ({ callIndex }) => taskAt(callIndex),
    },
    ...buildBlastResultOverrides(),
    ...buildJobsOverrides({
      jobs: [job],
      stdoutById: { [blastJobId]: stdout },
      stderrById: { [blastJobId]: stderr },
    }),
  ];
}
