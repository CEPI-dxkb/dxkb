import { clearTestCookies, mockNextRequest, setTestSession } from "@/test-helpers/api-route-helpers";

vi.mock("@/lib/app-service", () => ({
  createAppService: vi.fn(),
}));

import { POST } from "../route";
import { createAppService } from "@/lib/app-service";
import { UpstreamError } from "@/lib/api/upstream-failure";

const mockCreateAppService = vi.mocked(createAppService);

const mockAppService = {
  enumerateTasksFiltered: vi.fn(),
  enumerateTasksByStatuses: vi.fn(),
};

describe("POST /api/services/app-service/jobs/enumerate-tasks-filtered", () => {
  beforeEach(() => {
    setTestSession();
    mockCreateAppService.mockReturnValue(mockAppService as never);
  });

  it("returns 401 when no auth token is available", async () => {
    clearTestCookies();

    const request = mockNextRequest({ method: "POST", body: {} });

    const response = await POST(request, {});
    const data = (await response.json()) as { error?: string };

    expect(response.status).toBe(401);
    expect(data).toEqual(
      expect.objectContaining({ error: "Authentication required" }),
    );
  });

  it("returns 400 when offset is negative", async () => {

    const request = mockNextRequest({
      method: "POST",
      body: { offset: -1 },
    });

    const response = await POST(request, {});
    const data = (await response.json()) as { error?: string };

    expect(response.status).toBe(400);
    expect(data).toEqual(
      expect.objectContaining({ error: "Invalid request parameters" }),
    );
  });

  it("returns 400 when limit exceeds 1000", async () => {

    const request = mockNextRequest({
      method: "POST",
      body: { limit: 1001 },
    });

    const response = await POST(request, {});
    const data = (await response.json()) as { error?: string };

    expect(response.status).toBe(400);
    expect(data).toEqual(
      expect.objectContaining({ error: "Invalid request parameters" }),
    );
  });

  it("returns 400 when sort_field is invalid", async () => {

    const request = mockNextRequest({
      method: "POST",
      body: { sort_field: "invalid_field" },
    });

    const response = await POST(request, {});
    const data = (await response.json()) as { error?: string };

    expect(response.status).toBe(400);
    expect(data).toEqual(
      expect.objectContaining({ error: "Invalid request parameters" }),
    );
  });

  it("applies defaults when body is empty", async () => {
    mockAppService.enumerateTasksFiltered.mockResolvedValue({ jobs: [], totalTasks: 0 });

    const request = mockNextRequest({ method: "POST", body: {} });

    await POST(request, {});

    expect(mockAppService.enumerateTasksFiltered).toHaveBeenCalledWith({
      offset: 0,
      limit: 200,
      include_archived: false,
      sort_field: undefined,
      sort_order: undefined,
      app: undefined,
      start_time: undefined,
      end_time: undefined,
    });
  });

  it("passes all filter params, including the date range, through to the service", async () => {
    mockAppService.enumerateTasksFiltered.mockResolvedValue({ jobs: [], totalTasks: 0 });

    const request = mockNextRequest({
      method: "POST",
      body: {
        offset: 50,
        limit: 25,
        include_archived: true,
        sort_field: "submit_time",
        sort_order: "desc",
        app: "GenomeAssembly2",
        start_time: "2026-01-01",
        end_time: "2026-01-31",
      },
    });

    await POST(request, {});

    expect(mockAppService.enumerateTasksFiltered).toHaveBeenCalledWith({
      offset: 50,
      limit: 25,
      include_archived: true,
      sort_field: "submit_time",
      sort_order: "desc",
      app: "GenomeAssembly2",
      start_time: "2026-01-01",
      end_time: "2026-01-31",
    });
  });

  it("returns jobs on success", async () => {
    const jobsList = [
      { id: "job-1", status: "completed" },
      { id: "job-2", status: "queued" },
    ];
    mockAppService.enumerateTasksFiltered.mockResolvedValue({ jobs: jobsList, totalTasks: 42 });

    const request = mockNextRequest({ method: "POST", body: {} });

    const response = await POST(request, {});
    const data = (await response.json()) as { jobs?: typeof jobsList; totalTasks?: number };

    expect(response.status).toBe(200);
    expect(data).toEqual({ jobs: jobsList, totalTasks: 42 });
  });

  it("returns 400 for a status group the list does not know", async () => {
    const request = mockNextRequest({
      method: "POST",
      body: { statuses: ["bogus"] },
    });

    const response = await POST(request, {});
    const data = (await response.json()) as { error?: string };

    expect(response.status).toBe(400);
    expect(data).toEqual(
      expect.objectContaining({ error: "Invalid request parameters" }),
    );
  });

  it("reads one status through the multi-status read, with the group expanded", async () => {
    mockAppService.enumerateTasksByStatuses.mockResolvedValue({
      jobs: [],
      totalTasks: 0,
    });

    const request = mockNextRequest({
      method: "POST",
      body: { offset: 400, limit: 200, statuses: ["completed"] },
    });

    const response = await POST(request, {});

    expect(response.status).toBe(200);
    expect(mockAppService.enumerateTasksByStatuses).toHaveBeenCalledWith(
      expect.objectContaining({
        offset: 400,
        limit: 200,
        statuses: ["completed"],
      }),
    );
    expect(mockAppService.enumerateTasksFiltered).not.toHaveBeenCalled();
  });

  it("expands the groups to the raw statuses, in canonical order, with every other filter", async () => {
    const jobsList = [{ id: "job-1", status: "failed" }];
    mockAppService.enumerateTasksByStatuses.mockResolvedValue({
      jobs: jobsList,
      totalTasks: 7,
    });

    const request = mockNextRequest({
      method: "POST",
      body: {
        offset: 0,
        limit: 200,
        include_archived: true,
        sort_field: "submit_time",
        sort_order: "desc",
        app: "GenomeAssembly2",
        start_time: "2026-01-01",
        end_time: "2026-01-31",
        statuses: ["failed", "running"],
      },
    });

    const response = await POST(request, {});
    const data = (await response.json()) as unknown;

    expect(mockAppService.enumerateTasksByStatuses).toHaveBeenCalledWith({
      offset: 0,
      limit: 200,
      include_archived: true,
      sort_field: "submit_time",
      sort_order: "desc",
      app: "GenomeAssembly2",
      start_time: "2026-01-01",
      end_time: "2026-01-31",
      statuses: ["running", "in-progress", "failed", "error"],
    });
    expect(data).toEqual({ jobs: jobsList, totalTasks: 7 });
  });

  it.each([
    [
      "one group of several statuses",
      ["failed"],
      "A filter on one status group can page through its first 5,000 jobs. Narrow the dates to see older jobs.",
    ],
    [
      "several groups",
      ["failed", "running"],
      "A filter with more than one status can page through its first 5,000 jobs. Choose a single status, or narrow the dates, to see older jobs.",
    ],
  ])(
    "returns 400 with the cap's reason for %s read past its first 5,000 jobs",
    async (_label, statuses, error) => {
      const request = mockNextRequest({
        method: "POST",
        body: { offset: 4900, limit: 200, statuses },
      });

      const response = await POST(request, {});
      const data = (await response.json()) as { error?: string };

      expect(response.status).toBe(400);
      expect(data).toEqual({ error });
      expect(mockAppService.enumerateTasksByStatuses).not.toHaveBeenCalled();
    },
  );

  it("answers a failed per-status read with that call's status and message", async () => {
    const message =
      "The BV-BRC job service did not respond within 30 s.";
    mockAppService.enumerateTasksByStatuses.mockRejectedValue(
      new UpstreamError({ status: 504, code: "upstream_timeout", message }),
    );

    const request = mockNextRequest({
      method: "POST",
      body: { offset: 0, limit: 200, statuses: ["failed", "running"] },
    });

    const response = await POST(request, {});
    const data = (await response.json()) as { error?: string };

    expect(response.status).toBe(504);
    expect(data).toEqual(expect.objectContaining({ error: message }));
  });

  it("pages a single raw status past 5,000 jobs", async () => {
    mockAppService.enumerateTasksByStatuses.mockResolvedValue({
      jobs: [],
      totalTasks: 9000,
    });

    const request = mockNextRequest({
      method: "POST",
      body: { offset: 8000, limit: 200, statuses: ["completed"] },
    });

    const response = await POST(request, {});

    expect(response.status).toBe(200);
  });

  it("strips unused app_spec, scheduler fields, and internal _-prefixed parameters while preserving list and rerun parameters", async () => {
    mockAppService.enumerateTasksFiltered.mockResolvedValue({
      jobs: [
        {
          id: "job-1",
          app: "GeneTree",
          status: "completed",
          submit_time: "2026-11-30T22:56:05Z",
          owner: "user@bvbrc",
          output_path: "/user@bvbrc/home/trees",
          output_file: "tree-1",
          app_spec: {
            id: "GeneTree",
            script: "App-GeneTree",
            label: "Build gene tree",
            description: "Long description blob",
          },
          hostname: "node-17",
          parent_id: "0",
          req_policy_data: { constraint: "sim" },
          req_is_control_task: 0,
          last_checked_time: "2026-11-30T23:03:55Z",
          stdout_shock_node: "shock-1",
          stderr_shock_node: "shock-2",
          parameters: {
            output_path: "/user@bvbrc/home/trees",
            output_file: "tree-1",
            tree_type: "viral_genome",
            alphabet: "DNA",
            _preflight: {
              cpu: 8,
              memory: "32G",
              runtime: 7200,
              policy_data: { constraint: "sim" },
            },
            _internal_flag: true,
          },
        },
      ],
      totalTasks: 1,
    });

    const request = mockNextRequest({ method: "POST", body: {} });
    const response = await POST(request, {});
    const data = (await response.json()) as {
      jobs: Record<string, unknown>[];
      totalTasks: number;
    };

    expect(response.status).toBe(200);
    expect(data.totalTasks).toBe(1);
    expect(data.jobs).toEqual([
      {
        id: "job-1",
        app: "GeneTree",
        status: "completed",
        submit_time: "2026-11-30T22:56:05Z",
        owner: "user@bvbrc",
        output_path: "/user@bvbrc/home/trees",
        output_file: "tree-1",
        parameters: {
          output_path: "/user@bvbrc/home/trees",
          output_file: "tree-1",
          tree_type: "viral_genome",
          alphabet: "DNA",
        },
      },
    ]);
  });

  it("trims the jobs of a multi-status read the same way", async () => {
    mockAppService.enumerateTasksByStatuses.mockResolvedValue({
      jobs: [
        {
          id: "job-1",
          app: "GeneTree",
          status: "failed",
          app_spec: { id: "GeneTree", description: "Long description blob" },
          hostname: "node-17",
          parameters: { output_file: "tree-1", _preflight: { cpu: 8 } },
        },
      ],
      totalTasks: 1,
    });

    const request = mockNextRequest({
      method: "POST",
      body: { statuses: ["failed"] },
    });
    const response = await POST(request, {});
    const data = (await response.json()) as unknown;

    expect(data).toEqual({
      jobs: [
        {
          id: "job-1",
          app: "GeneTree",
          status: "failed",
          parameters: { output_file: "tree-1" },
        },
      ],
      totalTasks: 1,
    });
  });
});
