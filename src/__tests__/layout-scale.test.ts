import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const repoRoot = resolve(__dirname, "..", "..");
const read = (path: string) => readFileSync(join(repoRoot, path), "utf8");
// Comments are stripped so a commented-out declaration cannot satisfy a match.
const readCss = (path: string) => read(path).replace(/\/\*[\s\S]*?\*\//g, "");
// The same for TSX/TS: block comments (JSX `{/* */}` too) and whole-line `//`
// comments go, so a class string that only a comment holds cannot pass a match.
const readSource = (path: string) =>
  read(path)
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");

describe("layout spacing scale", () => {
  it("defines the gutter and flow tokens once", () => {
    const css = readCss("src/app/globals.css");
    expect(css.match(/--spacing-gutter:/g)).toHaveLength(1);
    expect(css.match(/--spacing-flow:/g)).toHaveLength(1);
    expect(css).toMatch(/--spacing-gutter:\s*var\(--layout-gutter\)/);
    expect(css).toMatch(/--spacing-flow:\s*0\.75rem/);
  });

  it("steps the gutter from 8px to 12px and stops there", () => {
    const css = readCss("src/app/globals.css");
    expect(css).toMatch(/:root\s*\{\s*--layout-gutter:\s*--spacing\(2\);\s*\}/);
    expect(css).toMatch(
      /@media \(min-width: 40rem\)\s*\{\s*:root\s*\{\s*--layout-gutter:\s*--spacing\(3\);\s*\}\s*\}/,
    );
    // No wider step: the page gutter is 12px from 640px up, at every width.
    expect(css.match(/--layout-gutter:/g)).toHaveLength(2);
    expect(css).not.toMatch(/--layout-gutter:\s*--spacing\(4\)/);
  });

  it.each([
    "src/components/views/entity-view-shell.tsx",
    "src/components/organisms/landing-shell/landing-shell-client.tsx",
  ])("%s uses the tokens, not hard-coded gutters or the edge bleed", (file) => {
    const source = read(file);
    expect(source).toContain("px-gutter");
    expect(source).toContain("gap-flow");
    // The content region, not the tab, owns the offset from the header card.
    expect(source).toContain("py-flow");
    expect(source).not.toMatch(/lg:px-4/);
    expect(source).not.toMatch(/-mr-2 [^"]*lg:-mr-4/);
  });

  it.each([
    "src/app/(views)/genome/[genomeId]/genome-overview.tsx",
    "src/app/(views)/feature/[featureId]/feature-overview.tsx",
    "src/app/(views)/surveillance/[sampleId]/surveillance-overview.tsx",
    "src/app/(views)/strain/[strainId]/strain-overview.tsx",
    "src/app/(views)/serology/[sampleId]/serology-overview.tsx",
    "src/app/(views)/epitope/[epitopeId]/epitope-overview.tsx",
    "src/app/(views)/experiment/[experimentId]/experiment-overview.tsx",
  ])("%s sits its cards on the flow gap and leaves the bottom inset to the shell", (file) => {
    const source = read(file);
    expect(source).toContain('className="grid gap-flow xl:grid-cols-2"');
    expect(source).not.toMatch(/\bpb-6\b/);
  });

  // Titled sections stack 24px apart. `outer` counts `flex flex-col gap-6`
  // wrappers and `inner` the `flex min-w-0 flex-col gap-6` ones, so a wrapper
  // left at the old 32px is caught whichever one it is.
  it.each([
    ["src/app/organisms/all/views/overview.tsx", 0, 1],
    ["src/app/organisms/bacteria/views/overview.tsx", 0, 1],
    ["src/app/organisms/viruses/views/overview.tsx", 0, 1],
    ["src/components/organisms/taxon-views/overview.tsx", 1, 0],
    ["src/app/organisms/loading.tsx", 0, 0],
    ["src/app/(views)/taxonomy/[taxonId]/loading.tsx", 0, 0],
  ])(
    "%s stacks its titled sections 24px apart, not 32px",
    (file, outer, inner) => {
      const source = read(file);
      expect(source.match(/flex flex-col gap-6/g) ?? []).toHaveLength(outer);
      expect(source.match(/flex min-w-0 flex-col gap-6/g) ?? []).toHaveLength(
        inner,
      );
      expect(source).not.toContain("flex flex-col gap-8");
      expect(source).not.toContain("flex min-w-0 flex-col gap-8");
    },
  );

  // The summary tiles sit on the flow gap under the header card, like every other
  // card under it; only the titled sections below them stack 24px apart. The
  // loading skeletons put their one placeholder pair on the flow gap too.
  it("sits the taxon overview's summary tiles on the flow gap above its titled sections", () => {
    expect(read("src/components/organisms/taxon-views/overview.tsx")).toMatch(
      /<div className="flex flex-col gap-flow">\s*\{summary\}\s*<div className="flex flex-col gap-6">/,
    );
  });

  it.each([
    "src/app/organisms/all/views/overview.tsx",
    "src/app/organisms/bacteria/views/overview.tsx",
    "src/app/organisms/viruses/views/overview.tsx",
  ])("%s sits its KPI tiles on the flow gap above its titled sections", (file) => {
    expect(read(file)).toMatch(
      /<div className="flex flex-col gap-flow">\s*<Suspense fallback=\{<DataSummarySkeleton \/>\}>[\s\S]*?<div className="flex min-w-0 flex-col gap-6">/,
    );
  });

  it.each([
    "src/app/organisms/loading.tsx",
    "src/app/(views)/taxonomy/[taxonId]/loading.tsx",
  ])("%s sits the tile placeholder on the flow gap", (file) => {
    expect(read(file)).toContain('<div className="flex flex-col gap-flow py-flow">');
  });

  // Each placeholder matches the tiles that replace it, or the row jumps when
  // they stream in: the landing pages stream the 7-tile `DataSummary` grid, the
  // taxon page the 6-tile `TaxonomySummary` flex row.
  it.each([
    ["src/app/organisms/loading.tsx", "DataSummarySkeleton", "TaxonomySummarySkeleton"],
    [
      "src/app/(views)/taxonomy/[taxonId]/loading.tsx",
      "TaxonomySummarySkeleton",
      "DataSummarySkeleton",
    ],
  ])("%s draws %s, not %s", (file, drawn, other) => {
    const source = readSource(file);
    expect(source).toContain(`<${drawn} />`);
    expect(source).not.toContain(other);
  });

  it("sits the two side-by-side taxon overview cards on the flow gap", () => {
    expect(read("src/components/organisms/taxon-views/overview.tsx")).toContain(
      "flex flex-col gap-flow xl:max-h-167 xl:flex-row xl:items-stretch",
    );
  });

  // The body of the first rule whose selector is exactly `selector`, so
  // `.service-radio-group` does not match `.service-radio-group-item label`.
  const ruleBody = (css: string, selector: string) =>
    new RegExp(`(?:^|\\s)${selector.replace(".", "\\.")}\\s*\\{([^}]*)\\}`).exec(
      css,
    )?.[1] ?? "";

  it("gives the services shell one gutter, one vertical inset and the flow gap", () => {
    const css = readCss("src/app/globals.css");
    expect(ruleBody(css, ".service-container")).toContain(
      "@apply mx-auto max-w-6xl px-gutter py-6;",
    );
    // The services header is the shared `PageHeader`, whose plain variant
    // carries the 24px gap below it that `.service-header` used to.
    expect(readSource("src/components/headers/page-header.tsx")).toContain(
      'variant === "plain" && "mb-6"',
    );
    expect(css).not.toContain(".service-header");
    expect(ruleBody(css, ".service-form-section")).toContain(
      "@apply space-y-flow;",
    );
  });

  it("leaves the submit row's distance from the card above to the form's gap", () => {
    const body = ruleBody(readCss("src/app/globals.css"), ".service-form-controls");
    expect(body).toContain("@apply flex flex-row justify-end gap-4;");
    expect(body).not.toMatch(/\bmt-/);
  });

  it.each(["src/app/services/layout.tsx", "src/app/advanced-search/layout.tsx"])(
    "%s leaves the vertical inset to .service-container",
    (file) => {
      const source = read(file);
      expect(source).toContain('<main className="service-surface flex grow">');
      expect(source).not.toContain("py-8");
    },
  );

  it("insets the settings cards by the gutter", () => {
    expect(read("src/app/settings/layout.tsx")).toContain(
      'className="container mx-auto max-w-2xl px-gutter"',
    );
  });

  // The wrapper between top-level cards, and where a page wraps the footer in a
  // plain block, the `space-y-flow` that keeps its error alert off the buttons.
  const cardGrid = 'className="grid grid-cols-1 gap-flow md:grid-cols-12"';
  const flexStack = 'className="flex flex-col gap-flow"';
  const treeGrid =
    'className="grid grid-cols-1 items-start gap-flow md:grid-cols-2"';
  const footerWrapper = '<div className="space-y-flow md:col-span-12">';
  const cardColumn = '<div className="space-y-flow md:col-span-7">';
  it.each<[string, string[]]>([
    ["(genomics)/genome-assembly", [cardGrid, cardColumn]],
    ["(genomics)/similar-genome-finder", [cardGrid, footerWrapper]],
    ["(genomics)/variation-analysis", [cardGrid, cardColumn]],
    ["(metagenomics)/metagenomic-binning", [cardGrid, footerWrapper]],
    ["(metagenomics)/metagenomic-read-mapping", [cardGrid, footerWrapper]],
    ["(metagenomics)/taxonomic-classification", [cardGrid, footerWrapper]],
    ["(metagenomics)/mobile-element-detection", [cardGrid, footerWrapper]],
    ["(utilities)/fastq-utilities", [cardGrid, footerWrapper]],
    [
      "(structure-prediction)/protein-structure-prediction",
      [cardGrid, footerWrapper],
    ],
    ["(viral-tools)/sars-cov2-genome-analysis", [cardGrid]],
    ["(viral-tools)/sars-cov2-wastewater-analysis", [cardGrid, footerWrapper]],
    ["(viral-tools)/influenza-ha-subtype", [cardGrid, footerWrapper]],
    ["(viral-tools)/subspecies-classification", [cardGrid, footerWrapper]],
    ["(viral-tools)/viral-assembly", [cardGrid, footerWrapper]],
    ["(protein-tools)/meta-cats", [flexStack]],
    ["(protein-tools)/msa-snp-analysis", [flexStack]],
    ["(protein-tools)/stability-prediction", [cardGrid, footerWrapper]],
    [
      "(protein-tools)/proteome-comparison",
      [
        'className="grid grid-cols-1 gap-flow md:grid-cols-2"',
        '<div className="flex flex-col gap-flow">',
      ],
    ],
    ["(phylogenomics)/viral-genome-tree", [treeGrid]],
    ["(protein-tools)/gene-protein-tree", [treeGrid]],
    ["(structure-prediction)/stabilinnator", [cardGrid, footerWrapper]],
    ["(genomics)/blast", ['className="service-form-section"']],
    ["(genomics)/genome-alignment", ['className="service-form-section"']],
    ["(genomics)/genome-annotation", ['className="service-form-section"']],
    ["(genomics)/primer-design", ['className="service-form-section"']],
  ])("services/%s/page.tsx stacks its cards on the flow gap", (dir, strings) => {
    const source = read(`src/app/services/${dir}/page.tsx`);
    for (const expected of strings) expect(source).toContain(expected);
  });

  // The column inside the grid is also `<div className="flex flex-col gap-flow">`,
  // which contains `flexStack`, so the form wrapper is pinned by what it opens
  // onto: the grid of cards.
  it("services/(protein-tools)/proteome-comparison/page.tsx sits its form on the flow gap", () => {
    const source = read(
      "src/app/services/(protein-tools)/proteome-comparison/page.tsx",
    );
    expect(source).toMatch(
      /className="flex flex-col gap-flow"\s*>\s*<div className="grid grid-cols-1 gap-flow md:grid-cols-2">/,
    );
    expect(source).not.toContain('className="flex flex-col gap-4"');
  });

  it("sits the services index tiles on the flow gap", () => {
    const source = read("src/app/services/page.tsx");
    expect(source).toContain('<ul className="grid gap-flow sm:grid-cols-2">');
    expect(source).not.toContain('<ul className="grid gap-4 sm:grid-cols-2">');
  });

  it.each([
    "domains",
    "epitope",
    "experiment",
    "feature",
    "genome",
    "protein-structure",
    "serology",
    "strain",
    "surveillance",
    "taxa",
  ])("advanced-search/[type]/%s-search.tsx stacks its cards on the flow gap", (name) => {
    const source = read(`src/app/advanced-search/[type]/${name}-search.tsx`);
    expect(source).toContain(
      '<form onSubmit={handleSubmit} onReset={handleReset} className="space-y-flow">',
    );
  });

  // The Influenza Search form is no `[type]` page but sits in the same shell, and is
  // built like a service form, so it stacks its cards with `service-form-section`
  // (`space-y-flow`, pinned above); its page adds no wrapper of its own (the
  // layout's `service-container` carries `px-gutter py-6`).
  it("advanced-search/influenza/influenza-search.tsx stacks its cards on the flow gap", () => {
    const source = read("src/app/advanced-search/influenza/influenza-search.tsx");
    // The form's own class list starts with it (the rest reserves room for the sticky bar).
    expect(source).toMatch(/<form\s[\s\S]*?className="service-form-section[ "]/);
    const page = read("src/app/advanced-search/influenza/page.tsx");
    expect(page).not.toMatch(/className=/);
  });

  it("sits the featured-organism category grid on the flow gap", () => {
    const source = read(
      "src/components/organisms/genera-grid/featured-organism-categories-grid.tsx",
    );
    expect(source).not.toContain("gap-5");
    // The section (header over categories) and the stack of category groups.
    expect(source.match(/gap-flow/g) ?? []).toHaveLength(2);
  });

  // The Workspace page: the header card sits on the gutter with the flow offset under the
  // navbar; the row under it holds the table card and the rail-and-panel card (the
  // `ActionPanelShell` card), on the gutter both sides and one flow above and below, as the Jobs
  // row is; the loading skeleton reserves the header card's height for its place and lays out
  // the same row with the real shell (open or closed as the user left it), so the page does not
  // jump when it loads.
  it("pins the Workspace header, table row and skeleton call sites", () => {
    const source = read(
      "src/components/workspace/workspace-browser-presentation.tsx",
    );
    expect(source).toContain(
      '<div className="min-w-0 shrink-0 px-gutter pt-flow">',
    );
    // The resizable group's parent: so the rail card's right edge meets the header card's, and
    // the row ends one flow above the viewport's bottom edge.
    // Twice: the loaded row and the loading skeleton's, which mirrors it.
    expect(
      source.split(
        '<div className="flex min-h-0 flex-1 overflow-hidden px-gutter py-flow">',
      ),
    ).toHaveLength(3);
    // The skeleton draws the real shell beside its table card, as the loaded page does (twice:
    // the loaded page and the skeleton), with a 60px placeholder per rail tile; the hand-drawn
    // closed rail (a 1px separator and a 70px card) is gone.
    expect(source.split("<WorkspaceShell")).toHaveLength(3);
    expect(source).toContain('className="size-15 shrink-0 rounded-lg"');
    expect(source).not.toContain("w-px shrink-0 bg-border max-md:hidden");
    expect(source).not.toContain("md:w-17.5");
    // The old full-bleed skeleton (no gutter, no card, a toolbar bar outside the table) is gone.
    expect(source).not.toContain("min-h-[calc(100vh-12rem)]");
    expect(source).not.toContain('<Skeleton className="h-11 w-full rounded" />');
    // The table card is the shell's main content, with no gutter wrapper of its own.
    expect(source).not.toContain(
      '<div className="flex min-h-0 flex-1 flex-col px-gutter pb-flow">',
    );
    expect(source).not.toContain('<div className="min-h-0 flex-1 pt-flow">');
    expect(source).toContain('<div className="shrink-0 px-gutter pt-flow">');
    // The header card's height below `sm` by place (crumbs and the star take rows of their
    // own there); from `sm` the title-only 78px.
    expect(source).toContain(
      '<Skeleton\n          className={cn(\n            "w-full rounded-lg sm:h-19.5",',
    );
    for (const pin of [
      'place === "homeRoot" && "h-26.5",',
      'place === "homeFolder" && "h-30.5",',
      'place === "sharedRoot" && "h-17.5",',
      'place === "sharedFolder" && "h-21.5",',
    ]) {
      expect(source).toContain(pin);
    }
    // The old 16px band and the unpadded job card wrapper are gone.
    expect(source).not.toMatch(/"[^"]*\bspace-y-4\b[^"]*\bp-4\b[^"]*"/);
    expect(source).not.toContain('<div className="px-4">');
  });

  // The Genome Browser tab sits in the shell's fill region, which supplies the
  // offset from the header card, so neither the loaded root nor its skeleton
  // adds padding of its own.
  it("leaves the Genome Browser tab's offsets to the shell, loaded and loading", () => {
    const view = readSource("src/components/genome-browser/genome-browser-view.tsx");
    expect(view).toContain('className="isolate flex min-h-0 flex-1 flex-col"');
    expect(view).not.toContain("flex-col p-2");
    const skeleton = readSource(
      "src/components/genome-browser/genome-browser-skeleton.tsx",
    );
    expect(skeleton).toContain('className="flex flex-col gap-3"');
    expect(skeleton).not.toContain("gap-3 p-4");
  });

  // The record page has no shell, so its wrapper repeats the shell's gutter and
  // flow gap (as its loading.tsx does) and its title card is the shared
  // `PageHeader`, whose card carries the shell's `px-5 py-3`.
  it("sits the protein structure record page on the gutter and flow tokens", () => {
    const source = readSource(
      "src/app/(views)/protein-structure/protein-structure-member.tsx",
    );
    expect(source).toContain(
      '<div className="flex min-h-0 flex-1 flex-col gap-flow px-gutter pb-flow">',
    );
    expect(source).not.toContain("gap-3 px-3 pb-3");
    expect(source).toContain("<PageHeader");
    expect(source).not.toContain("bg-card px-4 py-3");
    expect(source).not.toContain("rounded-lg border bg-card px-5 py-3");
    expect(readSource("src/components/headers/page-header.tsx")).toContain(
      "rounded-lg border bg-card px-5 py-3",
    );
  });

  // The Jobs page has no shell: its root (and its loading placeholder, which
  // repeats it) owns the gutter, the offset under the navbar (the jobs layout's
  // `main` has none, since the job page below it sets its own), the flow gap
  // between the header card and the table, and the bottom offset. Its title is
  // the shared `PageHeader` card, and the old band above the table is gone.
  it("sits the Jobs page on the gutter and flow tokens, loaded and loading", () => {
    const root = 'className="flex min-h-0 flex-1 flex-col gap-flow px-gutter py-flow"';
    const browser = readSource("src/components/jobs/jobs-browser.tsx");
    expect(browser).toContain(root);
    expect(browser).toContain('<PageHeader entityType="Jobs" title="Jobs" />');
    expect(browser).not.toContain("<h1");
    expect(browser).not.toContain("space-y-flow overflow-hidden px-gutter py-3");
    const page = readSource("src/app/jobs/page.tsx");
    expect(page).toContain(root);
    expect(page).not.toContain("space-y-flow px-gutter py-3");
  });

  // A title-only `PageHeader` card is 70px below `sm` and 78px from it (label,
  // one title line and the card's padding), so each
  // loading placeholder for it is `h-17.5 sm:h-19.5` and the page does not move when
  // the header streams in. A details line adds a row (20px, plus its 4px
  // margin) the placeholder does not carry; a trail shares the label row at `sm`
  // and up, so it adds none. Retune these with `PageHeader`.
  it.each([
    "src/app/organisms/loading.tsx",
    "src/app/(views)/taxonomy/[taxonId]/loading.tsx",
    "src/app/(views)/domains-and-motifs/loading.tsx",
    "src/app/(views)/epitope/loading.tsx",
    "src/app/(views)/experiment/loading.tsx",
    "src/app/(views)/feature/loading.tsx",
    "src/app/(views)/genome/loading.tsx",
    "src/app/(views)/protein-structure/loading.tsx",
    "src/app/(views)/serology/loading.tsx",
    "src/app/(views)/strain/loading.tsx",
    "src/app/(views)/surveillance/loading.tsx",
    "src/app/(views)/taxonomy/loading.tsx",
    "src/app/jobs/page.tsx",
  ])("%s reserves the title-only page header's height while loading", (file) => {
    const source = readSource(file);
    expect(source).toMatch(/<Skeleton className="h-17.5 [^"]*sm:h-19.5" \/>/);
    // The sizes the old title-line placeholders and the old 72px card used.
    expect(source).not.toMatch(/<Skeleton className="h-(8 w-(32|48|64)|16 w-full|18 rounded-lg)" \/>/);
  });

  it("sits the similar-genome-finder results card on the flow gap below the form", () => {
    const source = readSource(
      "src/app/services/(genomics)/similar-genome-finder/results-section.tsx",
    );
    expect(source).toContain('<div className="mt-flow">');
    expect(source).not.toMatch(/\bmt-8\b/);
  });
});
