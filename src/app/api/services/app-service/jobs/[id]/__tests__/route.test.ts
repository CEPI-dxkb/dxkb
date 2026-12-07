import { http, HttpResponse } from "msw";
import {
  clearTestCookies,
  makeRouteContext,
  mockNextRequest,
  setTestSession,
} from "@/test-helpers/api-route-helpers";
import { server } from "@/test-helpers/msw-server";

vi.mock("@/lib/app-service", () => ({
  createAppService: vi.fn(),
}));

import { GET } from "../route";
import { createAppService } from "@/lib/app-service";

const mockCreateAppService = vi.mocked(createAppService);

const mockAppService = {
  queryTask: vi.fn(),
};

describe("GET /api/services/app-service/jobs/[id]", () => {
  beforeEach(() => {
    setTestSession();
    mockCreateAppService.mockReturnValue(mockAppService as never);
  });

  afterEach(() => {
    delete process.env.APP_SERVICE_URL;
  });

  it("returns 401 when no auth token is available", async () => {
    clearTestCookies();

    const request = mockNextRequest();

    const response = await GET(request, makeRouteContext({ id: "job-1" }));
    const data = (await response.json()) as { error?: string };

    expect(response.status).toBe(401);
    expect(data).toEqual(
      expect.objectContaining({ error: "Authentication required" }),
    );
  });

  it("returns the task on success", async () => {
    const task = {
      id: "job-1",
      status: "completed",
      app: "Homology",
      parameters: { output_path: "/u@bvbrc/home", output_file: "b1" },
    };
    mockAppService.queryTask.mockResolvedValue(task);

    const request = mockNextRequest();

    const response = await GET(request, makeRouteContext({ id: "job-1" }));
    const data = (await response.json()) as typeof task;

    expect(response.status).toBe(200);
    expect(data).toEqual(task);
    expect(mockAppService.queryTask).toHaveBeenCalledWith("job-1");
  });

  it("answers 404 end to end when the job service's mapping lacks the id", async () => {
    const actual =
      await vi.importActual<typeof import("@/lib/app-service")>(
        "@/lib/app-service",
      );
    mockCreateAppService.mockImplementation(actual.createAppService);
    process.env.APP_SERVICE_URL = "https://p3.theseed.test/services/app_service";
    server.use(
      http.post(process.env.APP_SERVICE_URL, () =>
        HttpResponse.json({ jsonrpc: "2.0", id: 1, result: [{}] }),
      ),
    );

    const response = await GET(
      mockNextRequest(),
      makeRouteContext({ id: "job-missing" }),
    );
    const data = (await response.json()) as { error?: string; code?: string };

    expect(response.status).toBe(404);
    expect(data).toEqual(
      expect.objectContaining({
        error: "Job job-missing was not found",
        code: "not_found",
      }),
    );
  });
});
