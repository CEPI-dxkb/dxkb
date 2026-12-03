import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { valueImportsMatching } from "@/test-helpers/static-imports";

const resultsDir = resolve(__dirname, "..");

// The charts bring in visx; a value import from the results shell puts them
// back in the run page's chunk. They are reached through the lazy wrappers.
const chartModule =
  /^@\/app\/services\/\(protein-tools\)\/vaxpipe\/runs\/components\/results\/(?:frequency-bar-chart|delta-box-plot)$/;

const shellFiles = [
  "results-section.tsx",
  "results-branch-card.tsx",
  "delta-box-plot-section.tsx",
];

describe("the Vaxpipe results shell", () => {
  it("recognizes a static import of a chart module, relative or aliased, and lets type imports and the lazy wrapper through", () => {
    const source = [
      'import { FrequencyBarChart } from "./frequency-bar-chart";',
      'import { DeltaBoxPlot } from "@/app/services/(protein-tools)/vaxpipe/runs/components/results/delta-box-plot";',
      'import {\n  FrequencyBarChart as Chart,\n} from "./frequency-bar-chart";',
      'export { FrequencyBarChart } from "./frequency-bar-chart";',
      'import type { FrequencyBarChartProps } from "./frequency-bar-chart";',
      'import { type FrequencyBarChartProps as Props } from "./frequency-bar-chart";',
      'import { LazyFrequencyBarChart } from "./lazy-results-charts";',
      'import { DeltaReuValue } from "./delta-reu-value";',
    ].join("\n");

    expect(valueImportsMatching(source, resultsDir, chartModule)).toEqual([
      "./frequency-bar-chart",
      "@/app/services/(protein-tools)/vaxpipe/runs/components/results/delta-box-plot",
      "./frequency-bar-chart",
      "./frequency-bar-chart",
    ]);
  });

  it("imports the chart modules only through lazy-results-charts", () => {
    const offenders = shellFiles.flatMap((file) =>
      valueImportsMatching(
        readFileSync(join(resultsDir, file), "utf8"),
        resultsDir,
        chartModule,
      ).map((specifier) => `${file}: ${specifier}`),
    );

    expect(offenders).toEqual([]);
  });

  it("keeps the lazy wrapper's own import of a chart dynamic", () => {
    const wrapper = readFileSync(
      join(resultsDir, "lazy-results-charts.tsx"),
      "utf8",
    );

    expect(valueImportsMatching(wrapper, resultsDir, chartModule)).toEqual([]);
    expect(wrapper).toMatch(/import\("\.\/frequency-bar-chart"\)/);
    expect(wrapper).toMatch(/import\("\.\/delta-box-plot"\)/);
    // Every chart is its own `dynamic` call with `ssr: false`.
    expect(wrapper.match(/\{\s*ssr:\s*false,\s*loading/g)).toHaveLength(2);
  });

  it("reaches the lazy wrapper from the branch card and from the box plot section", () => {
    const card = readFileSync(join(resultsDir, "results-branch-card.tsx"), "utf8");
    const section = readFileSync(
      join(resultsDir, "delta-box-plot-section.tsx"),
      "utf8",
    );

    expect(card).toMatch(/from "\.\/lazy-results-charts"/);
    expect(section).toMatch(/from "\.\/lazy-results-charts"/);
  });

  it("keeps the organisms helpers that read env out of the chart modules", () => {
    // `y-axis-ticks` imports `@/lib/services/organisms/utils`, which imports
    // `@/lib/env`: upstream code in a browser chunk.
    const envReaders =
      /^@\/(?:components\/organisms\/metadata-distributions\/_shared\/y-axis-ticks|lib\/services\/organisms\/utils)$/;
    const offenders = [
      "frequency-bar-chart.tsx",
      "delta-box-plot.tsx",
      "chart-parts.tsx",
    ].flatMap((file) =>
      valueImportsMatching(
        readFileSync(join(resultsDir, file), "utf8"),
        resultsDir,
        envReaders,
      ).map((specifier) => `${file}: ${specifier}`),
    );

    expect(offenders).toEqual([]);
  });
});
