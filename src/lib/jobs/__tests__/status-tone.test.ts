import { jobGroupTones, jobStatusTone } from "../status-tone";

describe("jobStatusTone", () => {
  it.each([
    ["queued", "info"],
    ["pending", "info"],
    ["init", "info"],
    ["running", "warning"],
    ["in-progress", "warning"],
    ["completed", "success"],
    ["failed", "destructive"],
    ["error", "destructive"],
    ["cancelled", "neutral"],
    ["deleted", "neutral"],
    ["something-new", "neutral"],
  ])("%s is %s", (status, tone) => {
    expect(jobStatusTone(status)).toBe(tone);
  });

  it("agrees with the group map the footer chips read", () => {
    expect(jobStatusTone("queued")).toBe(jobGroupTones.queued);
    expect(jobStatusTone("running")).toBe(jobGroupTones.running);
    expect(jobStatusTone("completed")).toBe(jobGroupTones.completed);
    expect(jobStatusTone("failed")).toBe(jobGroupTones.failed);
  });
});
