# Releasing DXKB

Releases are published at https://github.com/CEPI-dxkb/dxkb/releases. Pushing a version tag to `CEPI-dxkb/dxkb` starts `.github/workflows/release.yml`, which verifies the tagged commit and creates the release with generated notes. Nothing is built or attached: a release is its notes plus GitHub's automatic source archives, and deployments keep building from the tag.

## Before the first release (one time, repository admin)

The workflow publishes for anyone who can push a matching tag, and by default that is everyone with write access. Restrict release tags to the people trusted to publish before relying on the pipeline:

1. On `CEPI-dxkb/dxkb`, open Settings, Rules, Rulesets, New ruleset, New tag ruleset.
2. Name it `release-tags`, set Enforcement status to Active, and under Target tags add the pattern `v*`.
3. Under Rules, tick Restrict creations, Restrict updates and Restrict deletions.
4. Under Bypass list, add the Maintain and Admin roles (or the team that cuts releases).

Check it with `gh api repos/CEPI-dxkb/dxkb/rulesets --jq '.[] | select(.target == "tag") | {name, enforcement}'`, which should list `release-tags` as `active`. A tag pushed by anyone else is then rejected by GitHub, so it never starts the workflow.

## Cut a release

1. **Bump the version.** Open a PR that sets `version` in `package.json` (for example `0.6.5` to `0.7.0`) and merge it to `dev`. Use a patch bump for fixes, minor for features, major for breaking changes.
2. **Tag the commit.** Pull the latest `dev`, then tag the merge commit and push the tag to the CEPI repository, not your fork:

   ```bash
   git fetch upstream
   git tag v0.7.0 upstream/dev        # or a specific commit SHA
   git push upstream v0.7.0
   ```

3. **Watch the run.** The `Release` workflow in the Actions tab does two things:
   - `verify` runs `pnpm release:check` (see below), then `pnpm lint`, `pnpm typecheck`, `pnpm build` and `pnpm test`.
   - `publish` runs only if `verify` passed. It creates the release, titled with the tag, with notes generated from the PRs merged since the previous release.
4. **Check the page.** Open the release, skim the generated notes, and edit them in the GitHub UI if needed.

Create releases only by pushing a tag. If you click "Draft a new release" in the GitHub UI and let it create the tag, the release is published before `verify` runs, and the workflow's own `gh release create` then fails with "already exists".

### What `pnpm release:check <tag>` enforces

- The tag is `vMAJOR.MINOR.PATCH` or `vMAJOR.MINOR.PATCH-<pre-release>`.
- The tag's `MAJOR.MINOR.PATCH` equals `version` in `package.json` at the tagged commit. A pre-release tag matches the same core version, so `v0.7.0-rc.1` needs no `package.json` bump.
- The tagged commit is reachable from `origin/dev`. Locally the remote is usually called `upstream`, so run `RELEASE_BASE_REF=upstream/dev pnpm release:check v0.7.0` to try it before pushing.

### Pre-releases

A tag with a suffix, such as `v0.7.0-rc.1` or `v0.7.0-beta`, is published as a pre-release and is never marked "Latest". A tag without a suffix is a full release and becomes "Latest".

## Release checklist

Before tagging:

- [ ] The `release-tags` ruleset is active (see "Before the first release"). Only needed once.
- [ ] The version-bump PR is merged to `dev`, and `package.json` on `dev` shows the version you are about to release.
- [ ] CI on the latest `dev` commit is green. The release run repeats lint, typecheck, build and test, but not E2E or a11y, so a red E2E on `dev` would ship unnoticed.
- [ ] `git fetch upstream` is done, and you know the commit you are tagging (`upstream/dev`, or a specific SHA).
- [ ] The tag name is `vX.Y.Z` (or `vX.Y.Z-rc.N`), with a new version number that has never been public.

Tag and push:

- [ ] `git tag vX.Y.Z <sha>`
- [ ] `RELEASE_BASE_REF=upstream/dev pnpm release:check vX.Y.Z` prints `ok:`. This is the same check `verify` runs first, so a typo fails here instead of in CI.
- [ ] `git push upstream vX.Y.Z` (the remote that points at `CEPI-dxkb/dxkb`, not your fork).

After the run:

- [ ] Both `verify` and `publish` are green in the Actions tab.
- [ ] The release page shows the right title, the right pre-release or "Latest" marker, and sensible notes.
- [ ] If the release is going to a server, deploy from the tag.

## Tags vs releases

A **tag** is a git ref: a name pointing at one commit. It lives in the repository, shows on the Tags page and in `git tag`, and carries no notes or metadata (an annotated tag has a message, nothing more). A **release** is a GitHub object built on a tag. It adds a title, release notes, a pre-release flag, a "Latest" marker and optional attached files, and it is what appears on the Releases page.

Every release has a tag; a tag does not need a release. This pipeline treats the tag as the trigger and the release as the output, so a tag that fails `verify` never produces a release.

## Roll back a bad release

Prefer fixing forward with a new patch version. If a release must be withdrawn:

```bash
gh release delete v0.7.0 --repo CEPI-dxkb/dxkb --cleanup-tag --yes
```

`--cleanup-tag` also deletes the tag. Do not reuse a version number once it has been public; cut `v0.7.1` instead.

If `verify` fails, nothing was published. Delete the tag, fix the cause, and tag again:

```bash
git push upstream --delete v0.7.0
git tag -d v0.7.0
```

## Troubleshooting

Start with the failing step's log in the Actions tab. The tag check prints one line beginning `release check failed:`.

**The workflow did not start after pushing the tag.**
Check that the tag reached the right repository: `git ls-remote --tags upstream vX.Y.Z` should list it. Pushing to `origin` (your fork) never starts this workflow. Also check that the tag matches `vMAJOR.MINOR.PATCH` optionally followed by a suffix; `0.7.0` or `release-0.7.0` is ignored by the trigger. If `git push` was rejected with a rule violation, the `release-tags` ruleset blocked it: ask someone on its bypass list to push the tag.

**`"X" is not a valid release tag`**
The tag is malformed: no leading `v`, a missing component, a leading zero (`v01.2.3`), or a stray character (`v0.7.0+build`). Delete the tag (see "Roll back a bad release") and push a correct one.

**`tag version X does not match package.json version Y`**
Either `package.json` was not bumped before tagging, or the tag sits on the wrong commit. Merge the bump to `dev` first, delete the tag, and tag the commit that contains it. A pre-release tag (`v0.7.0-rc.1`) is compared by its core version, so it needs `package.json` to say `0.7.0`.

**`tag vX.Y.Z (<sha>) is not reachable from origin/dev`**
The tagged commit is not on `dev`, usually because it is on a feature branch or an unmerged PR. Merge it to `dev`, then delete the tag and re-tag the merged commit.

**`base ref origin/dev not found`**
The repository was not fully fetched. In the workflow the checkout uses `fetch-depth: 0`, so this means the step was changed. Locally, the remote is usually named `upstream`: run `RELEASE_BASE_REF=upstream/dev pnpm release:check vX.Y.Z`.

**`verify` fails on lint, typecheck, build or test.**
The run checked out the tagged commit, so a fix on `dev` does not reach it. Land the fix, delete the tag, and tag the new commit with the same version (nothing was published). Re-running the failed job is only worth it for a suspected flaky test, because it checks out the same commit.

**`publish` fails with `release with tag vX.Y.Z already exists`.**
A release for this tag was created some other way, usually through the GitHub UI. Look at the Releases page. If that release is what you want, there is nothing to do. If you want the workflow's version, delete the release without removing the tag (`gh release delete vX.Y.Z --repo CEPI-dxkb/dxkb --yes`) and re-run the `publish` job.

**`publish` fails with `HTTP 403: Resource not accessible by integration`.**
The workflow token could not write to the repository. The job asks for `contents: write` itself, so look at Settings, Actions, General, Workflow permissions, and at any organization policy that caps the token to read-only.

**The release notes list the wrong range of PRs.**
GitHub picks the previous release automatically from the earlier tags. To use a different start, generate the notes against a chosen tag and paste them into the release:

```bash
gh api repos/CEPI-dxkb/dxkb/releases/generate-notes \
  -f tag_name=vX.Y.Z -f previous_tag_name=vA.B.C --jq .body
```

Then update the release with `gh release edit vX.Y.Z --repo CEPI-dxkb/dxkb --notes-file <file>`, or edit it in the GitHub UI.

**The release has the wrong pre-release or "Latest" marker.**
Fix it in place: `gh release edit vX.Y.Z --repo CEPI-dxkb/dxkb --prerelease=false --latest`, or `--prerelease` for the reverse. Prefer fixing the tag name for next time: a `-` suffix is what makes a pre-release.

## First release

`dev` has no earlier tag, so the first release's generated notes list every PR ever merged and are very long. Publish it, then trim the body in the GitHub UI (edit release), or tag a baseline first. `package.json` is already at `0.6.5`, so `v0.6.5` can be tagged without a bump. To see the whole pipeline run before publishing anything real, push `v0.6.5-rc.1`, check the run and the resulting pre-release, then remove it with the rollback command above.
