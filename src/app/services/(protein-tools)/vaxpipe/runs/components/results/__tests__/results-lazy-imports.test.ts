import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

import ts from "typescript";

import { valueImportsMatching } from "@/test-helpers/static-imports";

const resultsDir = resolve(__dirname, "..");

// The charts bring in visx; a value import from the results shell puts them
// back in the run page's chunk. They are reached through the lazy wrappers.
const chartModule =
  /^@\/app\/services\/\(protein-tools\)\/vaxpipe\/runs\/components\/results\/(?:frequency-bar-chart|delta-box-plot)$/;

// What the shell may not import statically is everything the lazy wrappers
// stand in for; the wrappers and those modules are the ones that may.
const lazyWrappers = ["lazy-results-charts.tsx", "lazy-structure-panel.tsx"];
const lazyModules = [
  "frequency-bar-chart.tsx",
  "delta-box-plot.tsx",
  "structure-panel.tsx",
];

/** Every non-test source file of the results folder that is not a lazy wrapper or a module behind one: a new file is scanned without anyone remembering to list it. */
function listShellFiles(): string[] {
  return readdirSync(resultsDir)
    .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
    .filter((file) => ![...lazyWrappers, ...lazyModules].includes(file))
    .sort();
}

const shellFiles = listShellFiles();

/** The `dynamic(...)` calls in `source`, each with whether its options say `ssr: false`, however they are laid out; a comment that mentions it is not an option. */
function dynamicCalls(source: string): { ssrOff: boolean }[] {
  const file = ts.createSourceFile(
    "wrapper.tsx",
    source,
    ts.ScriptTarget.Latest,
    false,
    ts.ScriptKind.TSX,
  );
  const calls: { ssrOff: boolean }[] = [];
  const visit = (node: ts.Node) => {
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === "dynamic"
    ) {
      const options = node.arguments.at(1);
      calls.push({
        ssrOff:
          options !== undefined &&
          ts.isObjectLiteralExpression(options) &&
          options.properties.some(
            (property) =>
              ts.isPropertyAssignment(property) &&
              property.name.getText(file) === "ssr" &&
              property.initializer.kind === ts.SyntaxKind.FalseKeyword,
          ),
      });
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return calls;
}

const viewersDir = resolve(
  __dirname,
  "../../../../../../../../components/workspace/file-viewer/viewers",
);

// The structure panel brings in the Mol* viewer's hook and skin, and Mol*
// itself: none of it may be a static import of the shell or of the lazy
// wrapper, which reaches the panel through `dynamic`.
const structureModule =
  /^(?:@\/app\/services\/\(protein-tools\)\/vaxpipe\/runs\/components\/results\/structure-panel|@\/components\/workspace\/file-viewer\/viewers\/(?:structure-source-viewer|use-molstar-plugin|molstar-residues|molstar-loader)|molstar\/.*)$/;

describe("the Vaxpipe results shell", () => {
  it("scans every source file of the results folder but the lazy wrappers and the modules behind them", () => {
    expect(shellFiles).toEqual(
      expect.arrayContaining([
        "chart-parts.tsx",
        "chart-sizes.ts",
        "delta-box-plot-section.tsx",
        "results-branch-card.tsx",
        "results-consensus-table.tsx",
        "results-delivery-state.tsx",
        "results-downloads.tsx",
        "results-section.tsx",
        "results-selection.ts",
        "run-facts-card.tsx",
        // The pure half of the structure panel: it is scanned like the shell,
        // so it cannot grow a Mol* or viewer import.
        "structure-panel-model.ts",
      ]),
    );
    for (const file of [...lazyWrappers, ...lazyModules]) {
      expect(shellFiles).not.toContain(file);
    }
    expect(shellFiles.some((file) => file.includes("test"))).toBe(false);
    expect(shellFiles.some((file) => file.startsWith("__"))).toBe(false);
  });

  it("recognizes a dynamic() call and whether it turns server rendering off, however its options are laid out", () => {
    const source = [
      'import dynamic from "next/dynamic";',
      "// `ssr: false` in a comment is not an option.",
      'const a = dynamic(() => import("./a"), { loading: Spinner, ssr: false });',
      'const b = dynamic(() => import("./b"), {',
      "  ssr:",
      "    false,",
      "});",
      'const c = dynamic(() => import("./c"), { loading: Spinner });',
      'const d = dynamic(() => import("./d"), { ssr: true });',
      'const e = dynamic(() => import("./e"));',
    ].join("\n");

    expect(dynamicCalls(source).map((call) => call.ssrOff)).toEqual([
      true,
      true,
      false,
      false,
      false,
    ]);
  });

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
    expect(dynamicCalls(wrapper)).toEqual([{ ssrOff: true }, { ssrOff: true }]);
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

  it("recognizes a static import of the structure panel, the viewer or Mol*, and lets the lazy wrapper and type imports through", () => {
    const source = [
      'import { StructurePanel } from "./structure-panel";',
      'import { StructureSourceViewer } from "@/components/workspace/file-viewer/viewers/structure-source-viewer";',
      'import { applyResidueMarkers } from "@/components/workspace/file-viewer/viewers/molstar-residues";',
      'import "molstar/lib/mol-plugin-ui/skin/light.scss";',
      'import type { PluginUIContext } from "molstar/lib/mol-plugin-ui/context";',
      'import type { StructurePanelProps } from "./structure-panel";',
      'import { LazyStructurePanel } from "./lazy-structure-panel";',
    ].join("\n");

    expect(valueImportsMatching(source, resultsDir, structureModule)).toEqual([
      "./structure-panel",
      "@/components/workspace/file-viewer/viewers/structure-source-viewer",
      "@/components/workspace/file-viewer/viewers/molstar-residues",
      "molstar/lib/mol-plugin-ui/skin/light.scss",
    ]);
  });

  it("reaches the structure panel only through lazy-structure-panel, with ssr off", () => {
    const offenders = [...shellFiles, "lazy-structure-panel.tsx"].flatMap(
      (file) =>
        valueImportsMatching(
          readFileSync(join(resultsDir, file), "utf8"),
          resultsDir,
          structureModule,
        ).map((specifier) => `${file}: ${specifier}`),
    );
    const wrapper = readFileSync(
      join(resultsDir, "lazy-structure-panel.tsx"),
      "utf8",
    );
    const section = readFileSync(join(resultsDir, "results-section.tsx"), "utf8");

    expect(offenders).toEqual([]);
    expect(wrapper).toMatch(/import\("\.\/structure-panel"\)/);
    expect(dynamicCalls(wrapper)).toEqual([{ ssrOff: true }]);
    expect(section).toMatch(/from "\.\/lazy-structure-panel"/);
  });

  it("keeps each lazy wrapper free of the other's heavy module, so neither chunk pulls in both", () => {
    // Each wrapper is checked against its own module above; this covers the
    // cross case (a static structure panel import in the chart wrapper would
    // put Mol* in every chart page's chunk, and the reverse visx).
    const otherModule: Record<string, RegExp> = {
      "lazy-results-charts.tsx": structureModule,
      "lazy-structure-panel.tsx": chartModule,
    };
    const offenders = lazyWrappers.flatMap((file) =>
      valueImportsMatching(
        readFileSync(join(resultsDir, file), "utf8"),
        resultsDir,
        otherModule[file],
      ).map((specifier) => `${file}: ${specifier}`),
    );

    expect(Object.keys(otherModule).sort()).toEqual([...lazyWrappers].sort());
    expect(offenders).toEqual([]);
  });

  it("keeps Mol* behind dynamic import() in the residue markers and the loader", () => {
    const molstar = /^molstar\//;
    const offenders = ["molstar-residues.ts", "molstar-loader.ts"].flatMap(
      (file) =>
        valueImportsMatching(
          readFileSync(join(viewersDir, file), "utf8"),
          viewersDir,
          molstar,
        ).map((specifier) => `${file}: ${specifier}`),
    );
    const loader = readFileSync(join(viewersDir, "molstar-loader.ts"), "utf8");

    expect(offenders).toEqual([]);
    expect(loader).toMatch(/import\("molstar\/lib\/mol-script\/language\/builder"\)/);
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
