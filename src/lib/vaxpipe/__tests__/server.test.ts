import { http, HttpResponse } from "msw";

import type { VaxpipeRunParams } from "@/lib/forms/(protein-tools)/vaxpipe/vaxpipe-form-schema";
import { server } from "@/test-helpers/msw-server";

import { resolveVaxpipeWorkflowId, submitVaxpipeRun } from "../server";

const goweUrl = "https://gowe.test/api/v1";

const params: VaxpipeRunParams = {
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

const ok = (data: unknown, pagination?: unknown) =>
  HttpResponse.json({
    status: "ok",
    request_id: "r1",
    data,
    ...(pagination ? { pagination } : {}),
  });

/** The status and message of the failure a call ends in. */
async function failureOf(
  call: Promise<unknown>,
): Promise<{ status: number | undefined; message: string }> {
  const error = await call.then(
    () => new Error("the call did not fail"),
    (rejected: unknown) => rejected as { status?: number; message: string },
  );
  return { status: (error as { status?: number }).status, message: error.message };
}

function workflows(...rows: { id: string; name: string; created_at: string }[]) {
  return http.get(`${goweUrl}/workflows`, () =>
    ok({ workflows: rows }, { total: rows.length, has_more: false }),
  );
}

describe("vaxpipe GoWe server calls", () => {
  beforeEach(() => {
    process.env.GOWE_API_URL = `${goweUrl}/`;
    delete process.env.VAXPIPE_GOWE_WORKFLOW_ID;
    delete process.env.VAXPIPE_GOWE_FIXTURES;
  });
  afterEach(() => {
    delete process.env.GOWE_API_URL;
    delete process.env.VAXPIPE_GOWE_WORKFLOW_ID;
    delete process.env.VAXPIPE_GOWE_FIXTURES;
  });

  describe("resolveVaxpipeWorkflowId", () => {
    it("picks the newest workflow named vaxpipe, ignoring other names", async () => {
      server.use(
        workflows(
          { id: "wf_old", name: "vaxpipe", created_at: "2026-09-01T00:00:00Z" },
          { id: "wf_new", name: "vaxpipe", created_at: "2026-09-02T00:00:00Z" },
          { id: "wf_other", name: "not-vaxpipe", created_at: "2026-10-01T00:00:00Z" },
        ),
      );
      await expect(resolveVaxpipeWorkflowId("tok", undefined)).resolves.toBe(
        "wf_new",
      );
    });

    it("uses a pinned id without asking the server", async () => {
      await expect(resolveVaxpipeWorkflowId("tok", " wf_pinned ")).resolves.toBe(
        "wf_pinned",
      );
    });

    it("reads further pages while the server says there are more", async () => {
      server.use(
        http.get(`${goweUrl}/workflows`, ({ request }) => {
          const offset = new URL(request.url).searchParams.get("offset");
          return offset === "0"
            ? ok(
                {
                  workflows: [
                    { id: "wf_a", name: "vaxpipe", created_at: "2026-09-01T00:00:00Z" },
                  ],
                },
                { total: 2, has_more: true },
              )
            : ok(
                {
                  workflows: [
                    { id: "wf_b", name: "vaxpipe", created_at: "2026-09-05T00:00:00Z" },
                  ],
                },
                { total: 2, has_more: false },
              );
        }),
      );
      await expect(resolveVaxpipeWorkflowId("tok", undefined)).resolves.toBe(
        "wf_b",
      );
    });

    it("says so when no workflow is named vaxpipe", async () => {
      server.use(workflows());
      const failure = await failureOf(resolveVaxpipeWorkflowId("tok", undefined));
      expect(failure.status).toBe(503);
      expect(failure.message).toContain('no workflow named "vaxpipe"');
    });
  });

  describe("submitVaxpipeRun", () => {
    it("posts the submission with the raw token and returns the submission id", async () => {
      let received: { headers: Headers; body: unknown } | undefined;
      server.use(
        workflows({ id: "wf_new", name: "vaxpipe", created_at: "2026-09-02T00:00:00Z" }),
        http.post(`${goweUrl}/submissions`, async ({ request }) => {
          received = { headers: request.headers, body: await request.json() };
          return ok({ id: "sub_42", state: "PENDING" });
        }),
      );

      await expect(submitVaxpipeRun("un=u@bvbrc|sig", params)).resolves.toEqual({
        id: "sub_42",
        workflowId: "wf_new",
      });

      expect(received?.headers.get("authorization")).toBe("un=u@bvbrc|sig");
      expect(received?.headers.get("user-agent")).toContain("DXKB");
      const sent = received?.body as {
        workflow_id: string;
        output_destination: string;
        labels: unknown;
        inputs: Record<string, unknown>;
      };
      expect(sent.workflow_id).toBe("wf_new");
      expect(sent.output_destination).toBe("ws:///user@bvbrc/home/results/run-1");
      expect(sent.labels).toEqual({ sample: "3ft7", app: "dxkb" });
      expect(sent.inputs.sample).toBe("3ft7");
      expect(sent.inputs.esm_model).toHaveProperty("class", "Directory");
    });

    it("submits to the pinned workflow and with the overridden fixtures", async () => {
      process.env.VAXPIPE_GOWE_WORKFLOW_ID = "wf_pinned";
      process.env.VAXPIPE_GOWE_FIXTURES = JSON.stringify({
        esm_model: { class: "Directory", location: "file:///models/esm2" },
      });
      let body: { workflow_id?: string; inputs?: Record<string, unknown> } = {};
      server.use(
        http.post(`${goweUrl}/submissions`, async ({ request }) => {
          body = (await request.json()) as typeof body;
          return ok({ id: "sub_7" });
        }),
      );

      await submitVaxpipeRun("tok", params);

      expect(body.workflow_id).toBe("wf_pinned");
      expect(body.inputs?.esm_model).toEqual(
        expect.objectContaining({ location: "file:///models/esm2" }),
      );
    });

    it("keeps GoWe's own words when it rejects the submission", async () => {
      server.use(
        workflows({ id: "wf_new", name: "vaxpipe", created_at: "2026-09-02T00:00:00Z" }),
        http.post(`${goweUrl}/submissions`, () =>
          HttpResponse.json(
            { error: { code: "invalid_input", message: "input structure is required" } },
            { status: 400 },
          ),
        ),
      );
      const failure = await failureOf(submitVaxpipeRun("tok", params));
      expect(failure.status).toBe(400);
      expect(failure.message).toContain("input structure is required");
    });

    it("adds the gateway's hint to its refusal", async () => {
      server.use(
        http.get(`${goweUrl}/workflows`, () =>
          HttpResponse.json(
            { error: "path not allowed", hint: "Use /api/v1/workflows via the proxy." },
            { status: 403 },
          ),
        ),
      );
      const failure = await failureOf(submitVaxpipeRun("tok", params));
      expect(failure.status).toBe(403);
      expect(failure.message).toContain("Use /api/v1/workflows via the proxy.");
    });

    it("reports an unavailable server as 503, never its page markup", async () => {
      server.use(
        http.get(`${goweUrl}/workflows`, () =>
          new HttpResponse("<html><head><title>Maintenance</title></head></html>", {
            status: 503,
            headers: { "Content-Type": "text/html" },
          }),
        ),
      );
      const failure = await failureOf(submitVaxpipeRun("tok", params));
      expect(failure.status).toBe(503);
      expect(failure.message).toContain("Maintenance");
      expect(failure.message).not.toContain("<html");
    });

    it("treats a 200 that carries an error as a failure", async () => {
      server.use(
        workflows({ id: "wf_new", name: "vaxpipe", created_at: "2026-09-02T00:00:00Z" }),
        http.post(`${goweUrl}/submissions`, () =>
          HttpResponse.json({ error: { code: "quota", message: "too many runs" } }),
        ),
      );
      const failure = await failureOf(submitVaxpipeRun("tok", params));
      expect(failure.status).toBe(502);
      expect(failure.message).toContain("too many runs");
    });

    it("fails when GoWe accepts the run but returns no id", async () => {
      server.use(
        workflows({ id: "wf_new", name: "vaxpipe", created_at: "2026-09-02T00:00:00Z" }),
        http.post(`${goweUrl}/submissions`, () => ok({})),
      );
      const failure = await failureOf(submitVaxpipeRun("tok", params));
      expect(failure.message).toContain("no submission id");
    });

    it("says GOWE_API_URL is missing, as a 503 the route can show", async () => {
      delete process.env.GOWE_API_URL;
      const failure = await failureOf(submitVaxpipeRun("tok", params));
      expect(failure.status).toBe(503);
      expect(failure.message).toContain("GOWE_API_URL");
    });

    it("says GOWE_API_URL is not a URL when the name was pasted into the value", async () => {
      process.env.GOWE_API_URL = "GOWE_API_URL=https://gowe.test/api/v1";
      const failure = await failureOf(submitVaxpipeRun("tok", params));
      expect(failure.status).toBe(503);
      expect(failure.message).toContain("must be an absolute http(s) URL");
    });

    it("says the fixture override is malformed, as a 503 the route can show", async () => {
      process.env.VAXPIPE_GOWE_WORKFLOW_ID = "wf_pinned";
      process.env.VAXPIPE_GOWE_FIXTURES = "{not json";
      const failure = await failureOf(submitVaxpipeRun("tok", params));
      expect(failure.status).toBe(503);
      expect(failure.message).toContain("VAXPIPE_GOWE_FIXTURES is not valid JSON");
    });
  });
});
