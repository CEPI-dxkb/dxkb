import { clearTestCookies, mockNextRequest, setTestSession } from "@/test-helpers/api-route-helpers";

vi.mock("@/lib/app-service", () => ({
  createAppService: vi.fn(),
}));

import { POST } from "../route";
import { createAppService } from "@/lib/app-service";

const mockCreateAppService = vi.mocked(createAppService);

const mockAppService = {
  enumerateTasksFiltered: vi.fn(),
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
});
