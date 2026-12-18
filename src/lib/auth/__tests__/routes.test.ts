import { isProtectedPagePath, signInHref } from "../routes";

describe("isProtectedPagePath", () => {
  it("leaves every /services path public (service layouts gate the form)", () => {
    expect(isProtectedPagePath("/services/blast")).toBe(false);
    expect(isProtectedPagePath("/services/genome-annotation")).toBe(false);
    expect(isProtectedPagePath("/services")).toBe(false);
    expect(isProtectedPagePath("/services/")).toBe(false);
    expect(isProtectedPagePath("/services-old")).toBe(false);
  });

  it("returns true for /workspace paths", () => {
    expect(isProtectedPagePath("/workspace")).toBe(true);
    expect(isProtectedPagePath("/workspace/user1/home")).toBe(true);
  });

  it("returns true for /workspace/public exact path and sub-paths", () => {
    expect(isProtectedPagePath("/workspace/public")).toBe(true);
    expect(isProtectedPagePath("/workspace/public/")).toBe(true);
    expect(isProtectedPagePath("/workspace/public/user@bvbrc")).toBe(true);
    expect(
      isProtectedPagePath(
        "/workspace/public/ntvy@patricbrc.org/2023-NVDDTHD/GD63ONT_DuongQC",
      ),
    ).toBe(true);
  });

  it("returns true for /workspace/workshop exact path and sub-paths", () => {
    expect(isProtectedPagePath("/workspace/workshop")).toBe(true);
    expect(isProtectedPagePath("/workspace/workshop/")).toBe(true);
    expect(isProtectedPagePath("/workspace/workshop/some-event")).toBe(true);
  });

  it("does not classify unrelated prefix lookalikes as protected", () => {
    expect(isProtectedPagePath("/workspaces")).toBe(false);
    expect(isProtectedPagePath("/jobs-board")).toBe(false);
    expect(isProtectedPagePath("/settings-guide")).toBe(false);
    expect(isProtectedPagePath("/viewers")).toBe(false);
    expect(isProtectedPagePath("/copilots")).toBe(false);
  });

  it("returns true for /jobs paths", () => {
    expect(isProtectedPagePath("/jobs")).toBe(true);
    expect(isProtectedPagePath("/jobs/123")).toBe(true);
  });

  it("returns true for /copilot paths", () => {
    expect(isProtectedPagePath("/copilot")).toBe(true);
    expect(isProtectedPagePath("/copilot/some-page")).toBe(true);
  });

  it("returns true for /settings paths", () => {
    expect(isProtectedPagePath("/settings")).toBe(true);
    expect(isProtectedPagePath("/settings/profile")).toBe(true);
  });

  it("returns true for /viewer paths", () => {
    expect(isProtectedPagePath("/viewer")).toBe(true);
    expect(isProtectedPagePath("/viewer/structure")).toBe(true);
    expect(isProtectedPagePath("/viewer/structure/some/file.pdb")).toBe(true);
  });

  it("returns false for public paths", () => {
    expect(isProtectedPagePath("/")).toBe(false);
    expect(isProtectedPagePath("/search")).toBe(false);
    expect(isProtectedPagePath("/sign-in")).toBe(false);
    expect(isProtectedPagePath("/about")).toBe(false);
  });
});

describe("signInHref", () => {
  it("keeps a plain path readable", () => {
    expect(signInHref("/workspace/public")).toBe(
      "/sign-in?redirect=/workspace/public",
    );
  });

  it("escapes a query and a percent sign inside the destination", () => {
    expect(signInHref("/search?q=flu&page=2")).toBe(
      "/sign-in?redirect=/search?q%3Dflu%26page%3D2",
    );
    expect(signInHref("/workspace/home/Genome%20Groups")).toBe(
      "/sign-in?redirect=/workspace/home/Genome%2520Groups",
    );
  });
});
