import { execFileSync } from "node:child_process";

// Gate for .github/workflows/release.yml: a tag may only publish a release when
// it is well formed, matches package.json, and sits on the default branch.
// Usage: pnpm release:check v0.7.0   (RELEASE_BASE_REF overrides origin/dev)

const defaultBaseRef = "origin/dev";

const numeric = "(?:0|[1-9]\\d*)";
const tagPattern = new RegExp(
  `^v(${numeric}\\.${numeric}\\.${numeric})(-[0-9A-Za-z]+(?:\\.[0-9A-Za-z]+)*)?$`,
);

export interface ReleaseTag {
  /** MAJOR.MINOR.PATCH, without the leading `v` or a pre-release suffix. */
  core: string;
  prerelease: boolean;
}

export interface CheckReleaseTagOptions {
  tag: string;
  baseRef: string;
  cwd?: string;
}

export function parseReleaseTag(tag: string): ReleaseTag {
  const match = tagPattern.exec(tag);
  if (!match?.[1]) {
    throw new Error(
      `"${tag}" is not a valid release tag; expected vMAJOR.MINOR.PATCH or vMAJOR.MINOR.PATCH-<pre-release> (for example v0.7.0 or v0.7.0-rc.1)`,
    );
  }
  // The pattern allows a hyphen only in the pre-release suffix.
  return { core: match[1], prerelease: tag.includes("-") };
}

function git(cwd: string | undefined, args: string[]): string {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

function resolveCommit(
  cwd: string | undefined,
  ref: string,
): string | undefined {
  try {
    return git(cwd, ["rev-parse", "--verify", "--quiet", `${ref}^{commit}`]);
  } catch {
    return undefined;
  }
}

function packageVersionAt(cwd: string | undefined, commit: string): string {
  const parsed: unknown = JSON.parse(git(cwd, ["show", `${commit}:package.json`]));
  const version =
    typeof parsed === "object" && parsed !== null && "version" in parsed
      ? parsed.version
      : undefined;
  if (typeof version !== "string") {
    throw new Error(`package.json at ${commit} has no "version" string`);
  }
  return version;
}

function isAncestor(
  cwd: string | undefined,
  commit: string,
  baseCommit: string,
): boolean {
  try {
    git(cwd, ["merge-base", "--is-ancestor", commit, baseCommit]);
    return true;
  } catch (error) {
    if (error instanceof Error && "status" in error && error.status === 1) {
      return false;
    }
    throw error;
  }
}

export function checkReleaseTag(options: CheckReleaseTagOptions): ReleaseTag {
  const { tag, baseRef, cwd } = options;
  const parsed = parseReleaseTag(tag);

  const commit = resolveCommit(cwd, `refs/tags/${tag}`);
  if (!commit) throw new Error(`tag ${tag} does not exist`);

  const packageVersion = packageVersionAt(cwd, commit);
  if (packageVersion !== parsed.core) {
    throw new Error(
      `tag version ${parsed.core} does not match package.json version ${packageVersion} at ${tag}; bump package.json in a PR first`,
    );
  }

  const baseCommit = resolveCommit(cwd, baseRef);
  if (!baseCommit) {
    throw new Error(
      `base ref ${baseRef} not found; fetch it (checkout fetch-depth: 0) or set RELEASE_BASE_REF`,
    );
  }
  if (!isAncestor(cwd, commit, baseCommit)) {
    throw new Error(
      `tag ${tag} (${commit.slice(0, 9)}) is not reachable from ${baseRef}; releases are cut from the default branch`,
    );
  }

  return parsed;
}

function main(): void {
  const tag = process.argv[2];
  if (!tag) {
    console.error("usage: pnpm release:check <tag>");
    process.exitCode = 2;
    return;
  }
  const baseRef = process.env.RELEASE_BASE_REF ?? defaultBaseRef;
  try {
    const result = checkReleaseTag({ tag, baseRef });
    console.log(
      `ok: ${tag} is a ${result.prerelease ? "pre-release" : "release"} of ${result.core} and is on ${baseRef}`,
    );
  } catch (error) {
    console.error(
      `release check failed: ${error instanceof Error ? error.message : String(error)}`,
    );
    process.exitCode = 1;
  }
}

if (process.env.VITEST !== "true") main();
