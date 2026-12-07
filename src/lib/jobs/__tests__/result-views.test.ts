import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createElement } from "react";
import { render, screen } from "@testing-library/react";
import { valueImportsMatching } from "@/test-helpers/static-imports";
import {
  getJobResultView,
  hasJobResultView,
  jobResultViews,
} from "../result-views";

const srcDir = resolve(__dirname, "../../..");
const blastModule = /^@\/components\/blast\//;

describe("job result views registry", () => {
  it("has no view for an app that registers none", () => {
    expect(getJobResultView("GenomeAssembly2")).toBeNull();
    expect(hasJobResultView("GenomeAssembly2")).toBe(false);
  });

  it("has no view for an empty app id", () => {
    expect(getJobResultView("")).toBeNull();
    expect(hasJobResultView("")).toBe(false);
  });

  it.each(["constructor", "toString", "__proto__", "hasOwnProperty"])(
    "does not mistake the inherited object key %s for a registered view",
    (appId) => {
      expect(getJobResultView(appId)).toBeNull();
      expect(hasJobResultView(appId)).toBe(false);
    },
  );

  it("answers only the apps registered in the record", () => {
    for (const appId of Object.keys(jobResultViews)) {
      expect(hasJobResultView(appId)).toBe(true);
      expect(getJobResultView(appId)).toBe(jobResultViews[appId]);
    }
  });

  it("opens the BLAST results view in the workspace layout", () => {
    expect(getJobResultView("Homology")?.layout).toBe("workspace");
  });

});

describe("a workspace view's loading placeholder", () => {
  it("holds the page's place with the job workspace shell's gutters, because a workspace view is the whole page body and its Frame has no padding", () => {
    const entry = getJobResultView("Homology");
    if (!entry) throw new Error("No Homology view");

    // The chunk has not loaded yet, so next/dynamic shows its `loading` component.
    const { unmount } = render(
      createElement(entry.component, {
        task: {
          id: "1",
          app: "Homology",
          status: "completed",
          submit_time: "2026-11-25T10:00:00Z",
          owner: "u@bvbrc",
          parameters: {},
        },
      }),
    );

    // Read from the shell's own source: the page offset on its root and the
    // gutters on its content row, so a retuned shell fails here.
    const shell = readFileSync(
      resolve("src/components/jobs/job-workspace-shell.tsx"),
      "utf8",
    );
    const shellClasses = (pattern: RegExp): string[] => {
      const match = pattern.exec(shell);
      if (!match) throw new Error(`The shell has no ${String(pattern)}`);
      return match[1].split(/\s+/);
    };
    const offset = shellClasses(/className="([^"]*\bpt-4\b[^"]*)"/).filter(
      (token) => token === "pt-4",
    );
    const gutters = shellClasses(/className="([^"]*\bpx-2\b[^"]*)"/).filter(
      (token) => /^(sm:|lg:)?px-\d/.test(token),
    );
    expect([...offset, ...gutters]).toHaveLength(4);
    expect(
      screen.getByRole("status", { name: "Loading results" }),
    ).toHaveClass(...offset, ...gutters);
    // The chunk resolves after the test and would mount the view without a query client.
    unmount();
  });
});

describe("the BLAST results view stays lazy", () => {
  const registry = readFileSync(
    resolve(srcDir, "lib/jobs/result-views.ts"),
    "utf8",
  );

  it("is imported by the registry only through a dynamic import()", () => {
    expect(registry).toMatch(
      /dynamic\(\s*\(\)\s*=>\s*import\("@\/components\/blast\/blast-results-view"\)/,
    );
  });

  it.each(["lib/jobs/result-views.ts", "components/jobs/job-live-view.tsx"])(
    "is not a static import of %s, which would put it in the job page's own chunk",
    (file) => {
      const source = readFileSync(resolve(srcDir, file), "utf8");

      expect(
        valueImportsMatching(source, resolve(srcDir, file, ".."), blastModule),
      ).toEqual([]);
    },
  );
});
