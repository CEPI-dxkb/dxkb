// @vitest-environment node
// A real, headless Mol* plugin (no canvas): the selection runs against the
// installed, patched package, not a mock. jsdom is left out because Mol*'s
// state code needs nothing from the DOM.
import { PluginContext } from "molstar/lib/mol-plugin/context";
import { DefaultPluginSpec } from "molstar/lib/mol-plugin/spec";
import { StructureElement, StructureProperties } from "molstar/lib/mol-model/structure";

import { readFixture } from "@/lib/vaxpipe/results/__tests__/fixtures";

import {
  applyResidueMarkers,
  clearResidueMarkers,
  type ResidueMarkerTarget,
} from "../molstar-residues";

const markerTag = "structure-component-residue-markers";

/** 3ft7 (a homodimer, chains A and B numbered 8 to 52), with chain A's residue 10 renumbered 9A. */
function pdbWithInsertionCode(): string {
  return readFixture("3ft7.pdb")
    .split("\n")
    .map((line) =>
      /^(?:ATOM|ANISOU)/.test(line) &&
      line.charAt(21) === "A" &&
      line.slice(22, 26).trim() === "10"
        ? `${line.slice(0, 22)}   9A${line.slice(27)}`
        : line,
    )
    .join("\n");
}

async function loadedPlugin(): Promise<PluginContext> {
  const plugin = new PluginContext(DefaultPluginSpec());
  await plugin.init();
  const data = await plugin.builders.data.rawData({
    data: pdbWithInsertionCode(),
    label: "3ft7",
  });
  const trajectory = await plugin.builders.structure.parseTrajectory(
    data,
    "pdb",
  );
  await plugin.builders.structure.hierarchy.applyPreset(trajectory, "default");
  return plugin;
}

function markerCells(plugin: PluginContext) {
  return plugin.state.data.selectQ((q) => q.root.subtree().withTag(markerTag));
}

/** The residues ("A24", "A9A") of a structure or loci, sorted. */
function residuesOf(loci: StructureElement.Loci): string[] {
  const residues = new Set<string>();
  StructureElement.Loci.forEachLocation(loci, (location) => {
    residues.add(
      `${StructureProperties.chain.auth_asym_id(location)}${String(StructureProperties.residue.auth_seq_id(location))}${StructureProperties.residue.pdbx_PDB_ins_code(location)}`,
    );
  });
  return [...residues].sort();
}

function markedResidues(plugin: PluginContext): string[] {
  const cells = markerCells(plugin);
  expect(cells).toHaveLength(1);
  const structure = cells[0].obj?.data as
    | Parameters<typeof StructureElement.Loci.all>[0]
    | undefined;
  if (structure === undefined) throw new Error("marker component has no data");
  return residuesOf(StructureElement.Loci.all(structure));
}

function selectedResidues(plugin: PluginContext): string[] {
  return [...plugin.managers.structure.selection.entries.values()].flatMap(
    (entry) => residuesOf(entry.selection),
  );
}

const a9: ResidueMarkerTarget = { chain: "A", resSeq: 9, insCode: "" };
const a9a: ResidueMarkerTarget = { chain: "A", resSeq: 9, insCode: "A" };
const a24: ResidueMarkerTarget = { chain: "A", resSeq: 24, insCode: "" };
const a30: ResidueMarkerTarget = { chain: "A", resSeq: 30, insCode: "" };

describe("applyResidueMarkers on a real Mol* plugin", () => {
  let plugin: PluginContext;

  beforeEach(async () => {
    plugin = await loadedPlugin();
  });

  afterEach(() => {
    plugin.dispose();
  });

  it("marks exactly the residues named, on the run's chain only, telling an insertion code apart", async () => {
    await applyResidueMarkers(plugin, [a9, a24]);

    // B24 exists (a homodimer) and 9A sits next to 9; neither is marked.
    expect(markedResidues(plugin)).toEqual(["A24", "A9"]);

    await applyResidueMarkers(plugin, [a9a]);
    expect(markedResidues(plugin)).toEqual(["A9A"]);
  });

  it("draws the markers as one coral ball-and-stick representation", async () => {
    await applyResidueMarkers(plugin, [a9, a24]);

    const [component] = markerCells(plugin);
    const children = plugin.state.data.selectQ((q) =>
      q.byRef(component.transform.ref).children(),
    );
    expect(children).toHaveLength(1);
    const [child] = children;
    expect(child.transform.params).toEqual(
      expect.objectContaining({
        type: expect.objectContaining({ name: "ball-and-stick" }) as unknown,
        colorTheme: expect.objectContaining({
          name: "uniform",
          params: expect.objectContaining({ value: 0xff7f50 }) as unknown,
        }) as unknown,
      }),
    );
    expect(child.status).toBe("ok");
  });

  it("replaces the previous markers rather than adding to them, even when calls overlap", async () => {
    const first = applyResidueMarkers(plugin, [a9]);
    const second = applyResidueMarkers(plugin, [a24]);
    await Promise.all([first, second]);

    expect(markedResidues(plugin)).toEqual(["A24"]);
  });

  it("selects the focus residue and keeps it marked even when it is not among the markers", async () => {
    await applyResidueMarkers(plugin, [a9, a24], a24);
    expect(selectedResidues(plugin)).toEqual(["A24"]);

    await applyResidueMarkers(plugin, [a9, a24], a30);
    expect(selectedResidues(plugin)).toEqual(["A30"]);
    expect(markedResidues(plugin)).toEqual(["A24", "A30", "A9"]);

    await applyResidueMarkers(plugin, [a9, a24]);
    expect(selectedResidues(plugin)).toEqual([]);
  });

  it("draws nothing for residues the structure does not have", async () => {
    await applyResidueMarkers(plugin, [{ chain: "A", resSeq: 999, insCode: "" }]);
    expect(markerCells(plugin)).toHaveLength(0);

    await applyResidueMarkers(plugin, []);
    expect(markerCells(plugin)).toHaveLength(0);
  });

  it("clearResidueMarkers removes the markers and the focus selection", async () => {
    await applyResidueMarkers(plugin, [a9, a24], a9);

    await clearResidueMarkers(plugin);

    expect(markerCells(plugin)).toHaveLength(0);
    expect(selectedResidues(plugin)).toEqual([]);
    // The structure itself is untouched.
    expect(plugin.managers.structure.hierarchy.current.structures).toHaveLength(1);
  });
});
