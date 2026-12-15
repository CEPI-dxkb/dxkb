import { serializeUiPreferenceCookie } from "../cookie";
import {
  parseUiPreference,
  parseUiPreferences,
  uiPreferenceSchemas,
} from "../schemas";
import { defaultUiPreferences, uiPreferenceDefinitions } from "../definitions";
import { overviewHiddenChartsLimit } from "@/lib/overview-charts";

describe("parseUiPreference", () => {
  it("returns the default when the cookie is absent", () => {
    expect(parseUiPreference("viewNavCollapsed", undefined)).toBe(false);
  });

  it("returns a stored value that matches the schema", () => {
    expect(parseUiPreference("viewNavCollapsed", "true")).toBe(true);
    expect(
      parseUiPreference(
        "workspacePanelLayout",
        '{"workspace-main":30,"workspace-details":70}',
      ),
    ).toStrictEqual({ "workspace-main": 30, "workspace-details": 70 });
  });

  it.each([
    ["malformed JSON", "{not json"],
    ["the wrong type", '"yes"'],
  ])("falls back to the default on %s", (_label, raw) => {
    expect(parseUiPreference("viewNavCollapsed", raw)).toBe(false);
  });

  it.each([
    ["a missing panel id", '{"workspace-main":30}'],
    ["an unknown panel id", '{"workspace-main":30,"workspace-details":70,"x":1}'],
    ["an out-of-range size", '{"workspace-main":-5,"workspace-details":105}'],
    ["a zero details share", '{"workspace-main":100,"workspace-details":0}'],
    ["a zero main share", '{"workspace-main":0,"workspace-details":100}'],
    ["both shares zero", '{"workspace-main":0,"workspace-details":0}'],
  ])("rejects a panel layout with %s", (_label, raw) => {
    expect(parseUiPreference("workspacePanelLayout", raw)).toStrictEqual(
      defaultUiPreferences.workspacePanelLayout,
    );
  });
});

describe("workspaceSort", () => {
  it("accepts a known field and direction", () => {
    expect(
      parseUiPreference("workspaceSort", '{"field":"size","direction":"desc"}'),
    ).toStrictEqual({ field: "size", direction: "desc" });
  });

  it.each(['{"field":"bogus","direction":"asc"}', '{"field":"name"}'])(
    "falls back to name ascending for %s",
    (raw) => {
      expect(parseUiPreference("workspaceSort", raw)).toStrictEqual({
        field: "name",
        direction: "asc",
      });
    },
  );
});

describe("compareRegionDensity", () => {
  const { cookieName, defaultValue } =
    uiPreferenceDefinitions.compareRegionDensity;
  const schema = uiPreferenceSchemas.compareRegionDensity;

  it("is its own cookie, Comfortable unless chosen", () => {
    expect(cookieName).toBe("dxkb-compare-region-density");
    expect(defaultValue).toBe("comfortable");
    expect(parseUiPreference("compareRegionDensity", undefined)).toBe("comfortable");
  });

  it("accepts the two densities and rejects anything else", () => {
    expect(schema.safeParse("compact").success).toBe(true);
    expect(schema.safeParse("dense").success).toBe(false);
    expect(parseUiPreference("compareRegionDensity", '"compact"')).toBe("compact");
    expect(parseUiPreference("compareRegionDensity", '"dense"')).toBe("comfortable");
  });
});

describe("resourceDetailPanelSize", () => {
  it("defaults to 30%", () => {
    expect(parseUiPreference("resourceDetailPanelSize", undefined)).toBe(30);
  });

  it("keeps a share under 10%, the 340 px minimum on a workspace wider than 3,400 px", () => {
    // 340 px of a 4,000 px workspace.
    expect(parseUiPreference("resourceDetailPanelSize", "8.5")).toBe(8.5);
    expect(parseUiPreference("resourceDetailPanelSize", "1")).toBe(1);
    expect(parseUiPreference("resourceDetailPanelSize", "60")).toBe(60);
  });

  it.each([
    ["zero", "0"],
    ["under 1%", "0.5"],
    ["over the 60% maximum", "61"],
    ["a negative share", "-8"],
  ])("rejects %s", (_label, raw) => {
    expect(parseUiPreference("resourceDetailPanelSize", raw)).toBe(30);
  });
});

describe("gridDensity", () => {
  it("defaults to compact and rejects unknown values", () => {
    expect(parseUiPreference("gridDensity", undefined)).toBe("compact");
    expect(parseUiPreference("gridDensity", '"comfortable"')).toBe("comfortable");
    expect(parseUiPreference("gridDensity", '"dense"')).toBe("compact");
  });
});

describe("copilotTab", () => {
  it("is its own cookie, on the right three quarters down unless moved", () => {
    expect(uiPreferenceDefinitions.copilotTab.cookieName).toBe("dxkb-copilot-tab");
    expect(parseUiPreference("copilotTab", undefined)).toStrictEqual({
      side: "right",
      top: 0.75,
    });
  });

  it("accepts a side and a height inside the tab's range", () => {
    expect(parseUiPreference("copilotTab", '{"side":"left","top":0.3}')).toStrictEqual({
      side: "left",
      top: 0.3,
    });
  });

  it.each([
    ["an unknown side", '{"side":"top","top":0.3}'],
    ["a height above the range", '{"side":"left","top":0.99}'],
    ["a height below the range", '{"side":"left","top":0.01}'],
    ["an extra field", '{"side":"left","top":0.3,"x":1}'],
  ])("falls back to the default on %s", (_label, raw) => {
    expect(parseUiPreference("copilotTab", raw)).toStrictEqual(
      defaultUiPreferences.copilotTab,
    );
  });
});

describe("out-of-schema cookie values", () => {
  it("yield the default for every key", () => {
    expect(
      parseUiPreferences(() => '{"unexpected":"shape","n":-1}'),
    ).toStrictEqual(defaultUiPreferences);
  });
});

describe("parseUiPreferences", () => {
  it("reads each preference from its own cookie", () => {
    const cookies: Record<string, string> = {
      "dxkb-view-nav-collapsed": "true",
      "dxkb-jobs-panel-layout": '{"jobs-main":60,"jobs-details":40}',
    };
    expect(parseUiPreferences((name) => cookies[name])).toStrictEqual({
      ...defaultUiPreferences,
      viewNavCollapsed: true,
      jobsPanelLayout: { "jobs-main": 60, "jobs-details": 40 },
    });
  });
});

describe("serializeUiPreferenceCookie", () => {
  const layout = { "workspace-main": 38.52, "workspace-details": 61.48 };

  it("writes a root-path, year-long, Lax cookie with a URI-encoded JSON value", () => {
    expect(
      serializeUiPreferenceCookie("workspacePanelLayout", layout, {
        secure: false,
      }),
    ).toBe(
      "dxkb-workspace-panel-layout=%7B%22workspace-main%22%3A38.52%2C%22workspace-details%22%3A61.48%7D; Path=/; Max-Age=31536000; SameSite=Lax",
    );
  });

  it("adds Secure on https", () => {
    expect(
      serializeUiPreferenceCookie("viewNavCollapsed", true, { secure: true }),
    ).toBe(
      "dxkb-view-nav-collapsed=true; Path=/; Max-Age=31536000; SameSite=Lax; Secure",
    );
  });

  it("round-trips through the parser after the URI decoding Next applies", () => {
    const cookie = serializeUiPreferenceCookie("workspacePanelLayout", layout, {
      secure: false,
    });
    const encodedValue = cookie.split("; ")[0].slice(cookie.indexOf("=") + 1);
    expect(
      parseUiPreference("workspacePanelLayout", decodeURIComponent(encodedValue)),
    ).toStrictEqual(layout);
  });
});

describe("overviewHiddenCharts", () => {
  const { cookieName, defaultValue } =
    uiPreferenceDefinitions.overviewHiddenCharts;
  const schema = uiPreferenceSchemas.overviewHiddenCharts;
  const nothingHidden = {
    genome: [],
    bacteria: [],
    viruses: [],
    otherTaxa: [],
  };

  it("is its own cookie, nothing hidden unless chosen", () => {
    expect(cookieName).toBe("dxkb-overview-hidden-charts");
    expect(defaultValue).toStrictEqual(nothingHidden);
    expect(parseUiPreference("overviewHiddenCharts", undefined)).toStrictEqual(
      nothingHidden,
    );
  });

  it("accepts a hidden list per view type", () => {
    expect(
      parseUiPreference(
        "overviewHiddenCharts",
        '{"genome":["host_group"],"bacteria":["collection_year"],"viruses":["isolation_country"],"otherTaxa":["amr_profile"]}',
      ),
    ).toStrictEqual({
      genome: ["host_group"],
      bacteria: ["collection_year"],
      viruses: ["isolation_country"],
      otherTaxa: ["amr_profile"],
    });
  });

  it("drops unknown view types, including the single taxon list an earlier build wrote", () => {
    expect(
      parseUiPreference(
        "overviewHiddenCharts",
        '{"genome":["host_group"],"viruses":[],"organism":["x"]}',
      ),
    ).toStrictEqual({ ...nothingHidden, genome: ["host_group"] });
    expect(
      parseUiPreference("overviewHiddenCharts", '{"taxon":["host_group"]}'),
    ).toStrictEqual(nothingHidden);
  });

  it("keeps one view type when another is missing or malformed", () => {
    expect(
      parseUiPreference(
        "overviewHiddenCharts",
        '{"bacteria":["collection_year"],"genome":"bad"}',
      ),
    ).toStrictEqual({ ...nothingHidden, bacteria: ["collection_year"] });
    expect(
      parseUiPreference(
        "overviewHiddenCharts",
        '{"bacteria":["collection_year"]}',
      ),
    ).toStrictEqual({ ...nothingHidden, bacteria: ["collection_year"] });
  });

  it("keeps a list of exactly the limit, and resets only the list one past it", () => {
    const atLimit = Array.from(
      { length: overviewHiddenChartsLimit },
      (_, index) => `f${String(index)}`,
    );
    const pastLimit = [...atLimit, "one_more"];
    expect(overviewHiddenChartsLimit).toBe(16);
    expect(
      schema.parse({ ...nothingHidden, bacteria: atLimit, viruses: ["host_group"] }),
    ).toStrictEqual({
      ...nothingHidden,
      bacteria: atLimit,
      viruses: ["host_group"],
    });
    expect(
      schema.parse({ ...nothingHidden, otherTaxa: pastLimit, bacteria: atLimit }),
    ).toStrictEqual({ ...nothingHidden, bacteria: atLimit });
  });

  it("resets a list past the limit or with an empty or oversized id, and a non-object value entirely", () => {
    const tooMany = Array.from({ length: 17 }, (_, index) => `f${String(index)}`);
    expect(
      schema.parse({ ...nothingHidden, genome: tooMany, bacteria: ["host_group"] }),
    ).toStrictEqual({ ...nothingHidden, bacteria: ["host_group"] });
    expect(
      schema.parse({
        ...nothingHidden,
        genome: [""],
        viruses: ["x".repeat(41)],
        otherTaxa: ["host_group"],
      }),
    ).toStrictEqual({ ...nothingHidden, otherTaxa: ["host_group"] });
    expect(parseUiPreference("overviewHiddenCharts", '["host_group"]')).toStrictEqual(
      nothingHidden,
    );
  });
});
