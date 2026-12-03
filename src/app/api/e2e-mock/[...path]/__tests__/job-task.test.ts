import { http } from "msw";
import { NextRequest } from "next/server";
import { GET as getJob } from "@/app/api/services/app-service/jobs/[id]/route";
import { jobTaskRecords } from "@/lib/e2e-fixtures/jobs";
import {
  makeRouteContext,
  mockNextRequest,
  setTestSession,
} from "@/test-helpers/api-route-helpers";
import { server } from "@/test-helpers/msw-server";
import { POST } from "../route";

/**
 * The job page's task read (`GET /api/services/app-service/jobs/<id>` → `AppService.queryTask` →
 * `AppService.query_tasks`) answered by the loopback, as `.env.e2e.test` points `APP_SERVICE_URL` at it: the real
 * route and the real JSON-RPC request, so a change to either that the loopback does not answer fails here.
 */
const loopbackUrl = "http://127.0.0.1:3020/api/e2e-mock/app-service";
const originalMockEnabled = process.env.E2E_MOCK_ENABLED;

beforeEach(() => {
  process.env.E2E_MOCK_ENABLED = "1";
  process.env.APP_SERVICE_URL = loopbackUrl;
  setTestSession();
  server.use(
    http.post(loopbackUrl, ({ request }) =>
      POST(new NextRequest(request), makeRouteContext({ path: ["app-service"] })),
    ),
  );
});

afterEach(() => {
  delete process.env.APP_SERVICE_URL;
  if (originalMockEnabled === undefined) {
    delete process.env.E2E_MOCK_ENABLED;
  } else {
    process.env.E2E_MOCK_ENABLED = originalMockEnabled;
  }
});

function readJob(id: string) {
  return getJob(
    mockNextRequest({ url: `http://localhost:3020/api/services/app-service/jobs/${id}` }),
    makeRouteContext({ id }),
  );
}

describe("the loopback's AppService.query_tasks, read through the job route", () => {
  it("answers a fixture task by id", async () => {
    const response = await readJob("job-completed");

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(jobTaskRecords["job-completed"]);
  });

  it("leaves an unknown id out of the mapping, which the route answers as a 404", async () => {
    const response = await readJob("job-unknown");

    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({
      error: expect.stringContaining("Job job-unknown was not found") as unknown,
    });
  });

  it("stays fail-closed for params that are not a list of job ids", async () => {
    const response = await POST(
      mockNextRequest({
        method: "POST",
        url: loopbackUrl,
        body: { id: 1, jsonrpc: "2.0", method: "AppService.query_tasks", params: ["job-completed"] },
      }),
      makeRouteContext({ path: ["app-service"] }),
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      error: {
        message: expect.stringContaining(
          "no fixture for JSON-RPC method 'AppService.query_tasks' at endpoint 'app-service'",
        ) as unknown,
      },
    });
  });
});
