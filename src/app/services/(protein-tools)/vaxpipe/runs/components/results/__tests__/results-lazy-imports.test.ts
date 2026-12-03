import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { valueImportsMatching } from "@/test-helpers/static-imports";

const resultsDir = resolve(__dirname, "..");

// The charts bring in visx; a value import from the results shell puts them
// back in the run page's chunk. They are reached through the lazy wrappers.
const chartModule =
  /^@\/app\/services\/\(protein-tools\)\/vaxpipe\/runs\/components\/results\/(?:frequency-bar-chart|delta-box-plot)$/;

const shellFiles = ["results-section.tsx", "results-branch-card.tsx"];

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
    expect(wrapper).toMatch(/ssr:\s*false/);
  });

  it("reaches the lazy wrapper from the branch card", () => {
    const card = readFileSync(join(resultsDir, "results-branch-card.tsx"), "utf8");

    expect(card).toMatch(/from "\.\/lazy-results-charts"/);
  });
});
