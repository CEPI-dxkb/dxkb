import { statusToErrorCode } from "../types";

describe("statusToErrorCode", () => {
  it.each([0, 200, 302])("maps the non-error status %i to unknown", (status) => {
    expect(statusToErrorCode(status)).toBe("unknown");
  });

  it("maps 401 to unauthenticated", () => {
    expect(statusToErrorCode(401)).toBe("unauthenticated");
  });

  it("maps 403 to forbidden", () => {
    expect(statusToErrorCode(403)).toBe("forbidden");
  });

  it("maps 404 to not_found", () => {
    expect(statusToErrorCode(404)).toBe("not_found");
  });

  it("maps 400 to validation", () => {
    expect(statusToErrorCode(400)).toBe("validation");
  });

  it("maps 422 to validation", () => {
    expect(statusToErrorCode(422)).toBe("validation");
  });

  it("maps 500 to upstream", () => {
    expect(statusToErrorCode(500)).toBe("upstream");
  });

  it("maps 502 to upstream", () => {
    expect(statusToErrorCode(502)).toBe("upstream");
  });
});
