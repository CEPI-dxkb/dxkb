import {
  getJobResultView,
  hasJobResultView,
  jobResultViews,
  type JobResultViewEntry,
} from "../result-views";

const stubEntry: JobResultViewEntry = {
  component: () => null,
  layout: "workspace",
};

describe("job result views registry", () => {
  afterEach(() => {
    delete jobResultViews.TestApp;
  });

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

  it("starts with no registered apps", () => {
    expect(Object.keys(jobResultViews)).toEqual([]);
  });

  it("answers a registered app with its entry, layout included", () => {
    jobResultViews.TestApp = stubEntry;

    expect(hasJobResultView("TestApp")).toBe(true);
    expect(getJobResultView("TestApp")).toBe(stubEntry);
    expect(getJobResultView("TestApp")?.layout).toBe("workspace");
  });

  it("answers only the apps registered in the record", () => {
    jobResultViews.TestApp = stubEntry;

    for (const appId of Object.keys(jobResultViews)) {
      expect(hasJobResultView(appId)).toBe(true);
      expect(getJobResultView(appId)).toBe(jobResultViews[appId]);
    }
    expect(hasJobResultView("OtherApp")).toBe(false);
  });
});
