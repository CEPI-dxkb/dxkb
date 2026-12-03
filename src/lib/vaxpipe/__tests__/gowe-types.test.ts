import { ApiCallError } from "@/lib/api/types";

import { goweNotConfiguredText, isGoweNotConfigured } from "../gowe-types";

function failure(status: number, message: string) {
  return new ApiCallError({ status, message, code: "upstream" });
}

describe("isGoweNotConfigured", () => {
  it("is true for the server's answer that GOWE_API_URL is not set", () => {
    expect(
      isGoweNotConfigured(
        failure(
          503,
          `The GoWe workflow service ${goweNotConfiguredText}: set GOWE_API_URL on this server to its base URL.`,
        ),
      ),
    ).toBe(true);
  });

  it("is false for a GoWe that is set wrongly or is down, which someone can act on", () => {
    expect(
      isGoweNotConfigured(
        failure(503, "The GoWe workflow service is misconfigured: GOWE_API_URL must be an absolute http(s) URL."),
      ),
    ).toBe(false);
    expect(isGoweNotConfigured(failure(504, "The GoWe workflow service did not respond."))).toBe(false);
    expect(isGoweNotConfigured(failure(503, "Maintenance"))).toBe(false);
  });

  it("is false for the same words from anywhere but a 503, and for a non-error", () => {
    expect(isGoweNotConfigured(failure(500, `GoWe ${goweNotConfiguredText}`))).toBe(false);
    expect(isGoweNotConfigured(new Error(`GoWe ${goweNotConfiguredText}`))).toBe(false);
    expect(isGoweNotConfigured(null)).toBe(false);
  });
});
