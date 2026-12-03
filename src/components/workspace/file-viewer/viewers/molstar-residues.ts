import type { PluginContext } from "molstar/lib/mol-plugin/context";
import type { MolScriptBuilder } from "molstar/lib/mol-script/language/builder";
import type { Color } from "molstar/lib/mol-util/color";

import { noop } from "@/lib/utils";

import { loadMolstarSelection } from "./molstar-loader";

/** A residue to mark: its chain, PDB residue number and insertion code ("" for none). */
export interface ResidueMarkerTarget {
  chain: string;
  resSeq: number;
  insCode: string;
}

/**
 * The key the marker component is created under. Mol* tags the component
 * `structure-component-<key>`, which is how the next call finds and removes it.
 */
const markerKey = "residue-markers";
const markerTag = `structure-component-${markerKey}`;

/** Coral, drawn as ball-and-stick over the cartoon: a shape, not only a colour. */
const markerColor = 0xff7f50 as Color;

/**
 * One queue per plugin: each call waits for the one before it, so a quick run
 * of selections cannot interleave a removal with another call's creation and
 * leave two marker components.
 */
const queues = new WeakMap<PluginContext, Promise<void>>();

function enqueue(
  plugin: PluginContext,
  task: () => Promise<void>,
): Promise<void> {
  const previous = queues.get(plugin) ?? Promise.resolve();
  const next = previous.catch(noop).then(task);
  queues.set(plugin, next);
  return next;
}

type Builder = typeof MolScriptBuilder;

/**
 * The atoms of the given residues, each looked up on its own chain
 * (`auth_asym_id`) by `auth_seq_id` and insertion code: one atom-groups query
 * per chain, merged.
 */
function residuesExpression(
  ms: Builder,
  residues: readonly ResidueMarkerTarget[],
) {
  const { macromolecular } = ms.struct.atomProperty;
  const chains = [...new Set(residues.map((residue) => residue.chain))];
  return ms.struct.combinator.merge(
    chains.map((chain) =>
      ms.struct.generator.atomGroups({
        "chain-test": ms.core.rel.eq([macromolecular.auth_asym_id(), chain]),
        "residue-test": ms.core.logic.or(
          residues
            .filter((residue) => residue.chain === chain)
            .map((residue) =>
              ms.core.logic.and([
                ms.core.rel.eq([macromolecular.auth_seq_id(), residue.resSeq]),
                ms.core.rel.eq([
                  macromolecular.pdbx_PDB_ins_code(),
                  residue.insCode,
                ]),
              ]),
            ),
        ),
      }),
    ),
  );
}

function sameResidue(a: ResidueMarkerTarget, b: ResidueMarkerTarget): boolean {
  return a.chain === b.chain && a.resSeq === b.resSeq && a.insCode === b.insCode;
}

async function removeMarkerComponents(plugin: PluginContext): Promise<void> {
  const cells = plugin.state.data.selectQ((q) =>
    q.root.subtree().withTag(markerTag),
  );
  if (cells.length === 0) return;
  const update = plugin.state.data.build();
  for (const cell of cells) update.delete(cell.transform.ref);
  await update.commit();
}

/**
 * Marks residues of the structure the plugin shows: removes the previous
 * markers, then draws all of `markers` as one coral ball-and-stick component.
 * Every marker is looked up on its own chain only, so a homodimer's other
 * chain stays unmarked. `focus` is also selected (Mol*'s selection tint, a
 * stronger mark than the coral) and the camera moves to it; without one the
 * selection is cleared and the camera stays. No text labels are drawn: Mol*'s
 * hover tooltip names a residue, and the page lists them as text.
 */
export function applyResidueMarkers(
  plugin: PluginContext,
  markers: readonly ResidueMarkerTarget[],
  focus?: ResidueMarkerTarget,
): Promise<void> {
  return enqueue(plugin, async () => {
    const { MolScriptBuilder: ms, Script, StructureSelection } =
      await loadMolstarSelection();
    await removeMarkerComponents(plugin);
    plugin.managers.structure.selection.clear();

    const structureCell =
      plugin.managers.structure.hierarchy.current.structures.at(0)?.cell;
    const structure = structureCell?.obj?.data;
    if (structureCell === undefined || structure === undefined) return;

    const drawn =
      focus === undefined ||
      markers.some((marker) => sameResidue(marker, focus))
        ? markers
        : [...markers, focus];
    if (drawn.length > 0) {
      const component =
        await plugin.builders.structure.tryCreateComponentFromExpression(
          structureCell.transform.ref,
          residuesExpression(ms, drawn),
          markerKey,
          { label: "Marked residues" },
        );
      // `undefined` when no residue matched: nothing to draw.
      if (component !== undefined) {
        await plugin.builders.structure.representation.addRepresentation(
          component,
          {
            type: "ball-and-stick",
            typeParams: { sizeFactor: 0.4 },
            color: "uniform",
            colorParams: { value: markerColor },
          },
        );
      }
    }

    if (focus === undefined) return;
    const loci = StructureSelection.toLociWithSourceUnits(
      Script.getStructureSelection(
        residuesExpression(ms, [focus]),
        structure,
      ),
    );
    plugin.managers.structure.selection.fromLoci("set", loci);
    plugin.managers.camera.focusLoci(loci);
  });
}

/** Removes the markers `applyResidueMarkers` drew and the focus selection. */
export function clearResidueMarkers(plugin: PluginContext): Promise<void> {
  return enqueue(plugin, async () => {
    await removeMarkerComponents(plugin);
    plugin.managers.structure.selection.clear();
  });
}
