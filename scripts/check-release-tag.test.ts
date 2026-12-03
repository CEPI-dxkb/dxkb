import { execFileSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { checkReleaseTag, parseReleaseTag } from "./check-release-tag";

const gitIdentity = [
  "-c",
  "user.name=Release Test",
  "-c",
  "user.email=release-test@example.test",
  "-c",
  "commit.gpgsign=false",
  "-c",
  "tag.gpgsign=false",
];

function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", [...gitIdentity, ...args], {
    cwd,
    encoding: "utf8",
  }).trim();
}

async function commitVersion(
  cwd: string,
  version: string,
  message: string,
): Promise<void> {
  await writeFile(
    join(cwd, "package.json"),
    JSON.stringify({ name: "fixture", version }),
  );
  git(cwd, "add", "package.json");
  git(cwd, "commit", "-q", "-m", message);
}

describe("parseReleaseTag", () => {
  it.each([
    ["v0.7.0", "0.7.0", false],
    ["v10.20.30", "10.20.30", false],
    ["v0.7.0-rc.1", "0.7.0", true],
    ["v1.0.0-beta", "1.0.0", true],
  ])("accepts %s", (tag, core, prerelease) => {
    expect(parseReleaseTag(tag)).toEqual({ core, prerelease });
  });

  it.each([
    "0.7.0",
    "v0.7",
    "v0.7.0.1",
    "v01.2.3",
    "v0.7.0-",
    "v0.7.0-rc..1",
    "v0.7.0+build",
    "release-0.7.0",
    "",
  ])("rejects %s", (tag) => {
    expect(() => parseReleaseTag(tag)).toThrow(/not a valid release tag/);
  });
});

describe("checkReleaseTag", () => {
  let repo: string;

  beforeEach(async () => {
    repo = await mkdtemp(join(tmpdir(), "release-tag-"));
    git(repo, "init", "-q", "-b", "dev");
    await commitVersion(repo, "0.7.0", "release 0.7.0");
  });

  afterEach(async () => {
    await rm(repo, { recursive: true, force: true });
  });

  it("accepts a lightweight tag on the base branch", () => {
    git(repo, "tag", "v0.7.0");
    expect(
      checkReleaseTag({ tag: "v0.7.0", baseRef: "dev", cwd: repo }),
    ).toEqual({ core: "0.7.0", prerelease: false });
  });

  it("accepts an annotated tag", () => {
    git(repo, "tag", "-a", "v0.7.0", "-m", "0.7.0");
    expect(
      checkReleaseTag({ tag: "v0.7.0", baseRef: "dev", cwd: repo }),
    ).toEqual({ core: "0.7.0", prerelease: false });
  });

  it("matches a pre-release tag against the core package version", () => {
    git(repo, "tag", "v0.7.0-rc.1");
    expect(
      checkReleaseTag({ tag: "v0.7.0-rc.1", baseRef: "dev", cwd: repo }),
    ).toEqual({ core: "0.7.0", prerelease: true });
  });

  it("rejects a malformed tag before touching git", () => {
    expect(() =>
      checkReleaseTag({ tag: "0.7.0", baseRef: "dev", cwd: repo }),
    ).toThrow(/not a valid release tag/);
  });

  it("rejects a tag that does not exist", () => {
    expect(() =>
      checkReleaseTag({ tag: "v0.7.0", baseRef: "dev", cwd: repo }),
    ).toThrow(/tag v0\.7\.0 does not exist/);
  });

  it("rejects a tag whose version differs from package.json", () => {
    git(repo, "tag", "v0.8.0");
    expect(() =>
      checkReleaseTag({ tag: "v0.8.0", baseRef: "dev", cwd: repo }),
    ).toThrow(/tag version 0\.8\.0 does not match package\.json version 0\.7\.0/);
  });

  it("rejects a tag on a commit that is not on the base branch", async () => {
    git(repo, "checkout", "-q", "-b", "feature");
    await commitVersion(repo, "0.8.0", "feature work");
    git(repo, "tag", "v0.8.0");
    git(repo, "checkout", "-q", "dev");
    expect(() =>
      checkReleaseTag({ tag: "v0.8.0", baseRef: "dev", cwd: repo }),
    ).toThrow(/not reachable from dev/);
  });

  it("reports a missing base ref instead of a generic git failure", () => {
    git(repo, "tag", "v0.7.0");
    expect(() =>
      checkReleaseTag({ tag: "v0.7.0", baseRef: "origin/dev", cwd: repo }),
    ).toThrow(/base ref origin\/dev not found/);
  });
});
