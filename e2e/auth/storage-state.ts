/**
 * Storage-state paths scoped per config, so concurrent `pnpm e2e` and
 * `pnpm a11y` runs do not race on one file; the shared setup spec picks its
 * path by project name. `a11ySummaryPath` and the CI-only `results.json` remain
 * single files shared between concurrent a11y sweeps.
 */

export const e2eSignedInStatePath = "e2e/.auth/e2e-signed-in.json";
export const a11ySignedInStatePath = "e2e/.auth/a11y-signed-in.json";

const signedInStateByProject: Record<string, string> = {
  "setup-signed-in": e2eSignedInStatePath,
  "a11y-setup-signed-in": a11ySignedInStatePath,
};

export function resolveSignedInStatePath(projectName: string): string {
  const statePath = signedInStateByProject[projectName];
  if (statePath) return statePath;
  throw new Error(
    `No storage-state path is registered for Playwright project "${projectName}". ` +
      `Add it to signedInStateByProject in e2e/auth/storage-state.ts and point the consuming ` +
      `projects' \`storageState\` at the same exported constant.`,
  );
}
