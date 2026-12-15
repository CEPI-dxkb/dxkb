import {
  applyTabAvailabilityDelta,
  diffTabAvailability,
} from "../tab-availability-delta";

describe("tab-availability-delta", () => {
  const baseTabs = [
    { key: "overview", label: "Overview", icon: "<svg>overview</svg>" },
    { key: "genomes", label: "Genomes", icon: "<svg>genomes</svg>" },
    {
      key: "structures",
      label: "Protein Structures",
      icon: "<svg>structures</svg>",
      enabled: false,
      disabledReason: "Checking…",
    },
  ] as const;

  it("emits only keys whose enabled state or disabledReason changed", () => {
    const updated = [
      baseTabs[0],
      {
        ...baseTabs[1],
        enabled: false,
        disabledReason: "No genomes for this taxon.",
      },
      { ...baseTabs[2], enabled: true, disabledReason: undefined },
    ];

    expect(diffTabAvailability(baseTabs, updated)).toEqual({
      genomes: {
        enabled: false,
        disabledReason: "No genomes for this taxon.",
      },
      structures: {
        enabled: true,
      },
    });
  });

  it("returns an empty delta when nothing changed", () => {
    expect(diffTabAvailability(baseTabs, baseTabs)).toEqual({});
    expect(applyTabAvailabilityDelta(baseTabs, {})).toBe(baseTabs);
  });

  it("merges availability deltas onto base tabs while preserving labels and icons", () => {
    const merged = applyTabAvailabilityDelta(baseTabs, {
      genomes: {
        enabled: false,
        disabledReason: "No genomes for this taxon.",
      },
      structures: { enabled: true },
    });

    expect(merged).toEqual([
      baseTabs[0],
      {
        key: "genomes",
        label: "Genomes",
        icon: "<svg>genomes</svg>",
        enabled: false,
        disabledReason: "No genomes for this taxon.",
      },
      {
        key: "structures",
        label: "Protein Structures",
        icon: "<svg>structures</svg>",
        enabled: true,
        disabledReason: undefined,
      },
    ]);
  });
});
