import { http, HttpResponse } from "msw";

import { server } from "@/test-helpers/msw-server";

import { submitServiceJob } from "../service-utils";

describe("submitServiceJob", () => {
  const appName = "GenomeAssembly2";
  const appParams = { genome_id: "123.4", output_path: "/my/output" };

  it("returns { success: true, job } on successful submit", async () => {
    const job = [{ id: "job-abc-123", app: appName, status: "queued" }];

    let capturedBody: unknown;

    server.use(
      http.post("/api/services/app-service/submit", async ({ request }) => {
        capturedBody = await request.json();
        return HttpResponse.json({ job });
      }),
    );

    const result = await submitServiceJob(appName, appParams);

    expect(capturedBody).toEqual({ app_name: appName, app_params: appParams });
    expect(result).toEqual({ success: true, job });
  });

  it("falls back to status text when JSON parsing fails on HTTP error", async () => {
    server.use(
      http.post("/api/services/app-service/submit", () => {
        return new HttpResponse("Internal Server Error", {
          status: 500,
          headers: { "Content-Type": "text/plain" },
        });
      }),
    );

    const result = await submitServiceJob(appName, appParams);

    expect(result).toEqual(
      expect.objectContaining({
        success: false,
        error: expect.stringMatching(/^HTTP 500/) as string,
      }),
    );
  });

  it("returns { success: false } with error message on network error", async () => {
    server.use(
      http.post("/api/services/app-service/submit", () => {
        return HttpResponse.error();
      }),
    );

    const result = await submitServiceJob(appName, appParams);

    expect(result).toEqual(
      expect.objectContaining({
        success: false,
        error: expect.stringContaining("fetch") as string,
      }),
    );
  });

  it("carries the HTTP status of a failed submit, so 504 reads as the job service never answering", async () => {
    server.use(
      http.post("/api/services/app-service/submit", () =>
        HttpResponse.json(
          { error: "The job service did not respond within 30 s." },
          { status: 504 },
        ),
      ),
    );

    const result = await submitServiceJob(appName, appParams);

    expect(result).toEqual(
      expect.objectContaining({
        success: false,
        error: "The job service did not respond within 30 s.",
        status: 504,
      }),
    );
  });

  it("returns the error message and details from a JSON error body", async () => {
    server.use(
      http.post("/api/services/app-service/submit", () => {
        return HttpResponse.json(
          { error: "Validation failed", details: { field: "genome_id" } },
          { status: 422 },
        );
      }),
    );

    const result = await submitServiceJob(appName, appParams);

    expect(result.error).toContain("Validation failed");
    expect(result.details).toEqual({ field: "genome_id" });
  });

  it("uses fallback message for non-Error exceptions", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValueOnce("string error");

    const result = await submitServiceJob(appName, appParams);

    expect(result).toEqual(
      expect.objectContaining({
        success: false,
        error: "Failed to submit service job",
      }),
    );

  });
});
