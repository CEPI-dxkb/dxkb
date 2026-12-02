import { http, HttpResponse } from "msw";

import {
  clearTestCookies,
  mockNextRequest,
  setTestSession,
} from "@/test-helpers/api-route-helpers";
import { server } from "@/test-helpers/msw-server";

import { POST } from "../route";

const goweUrl = "https://gowe.test/api/v1";

const body = {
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
  control_mode: "per_mutation",
  output_path: "/user@bvbrc/home/results",
  output_file: "run-1",
};

describe("POST /api/vaxpipe/submissions", () => {
  beforeEach(() => {
    setTestSession({ token: "un=u@bvbrc|sig", userId: "u@bvbrc" });
    process.env.GOWE_API_URL = goweUrl;
    delete process.env.VAXPIPE_GOWE_WORKFLOW_ID;
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => {
    delete process.env.GOWE_API_URL;
    vi.restoreAllMocks();
  });

  it("asks an anonymous caller to sign in", async () => {
    clearTestCookies();
    const response = await POST(mockNextRequest({ method: "POST", body }), {});
    expect(response.status).toBe(401);
  });

  it("rejects parameters the form's schema would reject, without calling GoWe", async () => {
    const response = await POST(
      mockNextRequest({ method: "POST", body: { ...body, iterations: 9999 } }),
      {},
    );
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      error: "Iterations must be a whole number between 1 and 500",
      code: "validation",
    });
  });

  it("rejects a chain other than A", async () => {
    const response = await POST(
      mockNextRequest({ method: "POST", body: { ...body, chain: "B" } }),
      {},
    );
    expect(response.status).toBe(400);
  });

  it("submits to GoWe and answers with the submission id as the job id", async () => {
    server.use(
      http.get(`${goweUrl}/workflows`, () =>
        HttpResponse.json({
          status: "ok",
          data: { workflows: [{ id: "wf_1", name: "vaxpipe", created_at: "2026-09-02T00:00:00Z" }] },
          pagination: { has_more: false },
        }),
      ),
      http.post(`${goweUrl}/submissions`, () =>
        HttpResponse.json({ status: "ok", data: { id: "sub_9" } }),
      ),
    );

    const response = await POST(mockNextRequest({ method: "POST", body }), {});

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      success: true,
      job: [{ id: "sub_9" }],
      workflow_id: "wf_1",
    });
  });

  it("answers a GoWe outage with its status and cause", async () => {
    server.use(
      http.get(`${goweUrl}/workflows`, () =>
        HttpResponse.json({ error: "down" }, { status: 503 }),
      ),
    );

    const response = await POST(mockNextRequest({ method: "POST", body }), {});

    expect(response.status).toBe(503);
    const reply = (await response.json()) as { error: string };
    expect(reply.error).toContain("The GoWe workflow service is unavailable");
  });
});
