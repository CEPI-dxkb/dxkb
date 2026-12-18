import type { PickRejection } from "@/hooks/services/use-pick-check";
import type { WorkspaceRepository } from "@/lib/services/workspace/workspace-repository";
import { formatUserFacingErrorMessage } from "@/lib/utils";

export const vaxpipePdbCheckBytes = 10 * 1024 * 1024;

const minChains = 2;
const minResidues = 10;
const minIdentityPercent = 95;
const maxListedChains = 4;

interface PdbChain {
  id: string;
  residues: string[];
}

export interface VaxpipePdbAnalysis {
  problem: string | null;
  summary: string | null;
}

function isMmcif(text: string): boolean {
  return /^data_/m.test(text) || text.includes("_atom_site.");
}

/** ATOM records of the first model, one entry per residue (alternate locations counted once). */
function parseChains(text: string): PdbChain[] {
  const chains = new Map<string, { names: string[]; seen: Set<string> }>();
  for (const line of text.split(/\r?\n/)) {
    if (line.startsWith("ENDMDL")) break;
    if (!line.startsWith("ATOM")) continue;
    const chainId = line.charAt(21).trim() || " ";
    const residueKey = line.slice(22, 27);
    let chain = chains.get(chainId);
    if (!chain) {
      chain = { names: [], seen: new Set() };
      chains.set(chainId, chain);
    }
    if (chain.seen.has(residueKey)) continue;
    chain.seen.add(residueKey);
    chain.names.push(line.slice(17, 20).trim());
  }
  return [...chains].map(([id, chain]) => ({ id, residues: chain.names }));
}

/** How many residues of `other` match chain A, position by position. */
function matchCount(main: PdbChain, other: PdbChain): number {
  let matches = 0;
  for (let index = 0; index < main.residues.length; index += 1) {
    if (main.residues[index] === other.residues[index]) matches += 1;
  }
  return matches;
}

/** "A: 58, B: 58, C: 58, D: 201, …" so a 9-chain complex does not print a wall of text. */
function listLengths(chains: PdbChain[]): string {
  const listed = chains
    .slice(0, maxListedChains)
    .map((chain) => `${chain.id}: ${String(chain.residues.length)}`)
    .join(", ");
  return chains.length > maxListedChains ? `${listed}, …` : listed;
}

function problemOnly(problem: string | null): VaxpipePdbAnalysis {
  return { problem, summary: null };
}

/**
 * The reason a picked PDB cannot run, or a one-line facts summary when it can. Mirrors the
 * backend's cheap checks (the server stays authoritative; no geometry), and a `truncated` text
 * cannot prove chain counts or lengths, so only its format is checked.
 */
export function analyzeVaxpipePdb(
  text: string,
  { truncated }: { truncated: boolean },
): VaxpipePdbAnalysis {
  if (isMmcif(text)) {
    return problemOnly(
      "mmCIF files are not supported. Convert the structure to PDB format and select that file.",
    );
  }
  const chains = parseChains(text);
  if (chains.length === 0) {
    return problemOnly(
      truncated ? null : "No ATOM records found. Select a structure in PDB format.",
    );
  }
  if (truncated) return problemOnly(null);
  if (chains.length < minChains) {
    return problemOnly(
      `Vaxpipe needs a symmetric homo-oligomer with at least two chains; this file has ${String(chains.length)}.`,
    );
  }
  const main = chains.find((chain) => chain.id === "A");
  const interfaceChain = chains.find((chain) => chain.id === "B");
  if (!main || !interfaceChain) {
    const found = chains.map((chain) => chain.id).join(", ");
    return problemOnly(`Chains A and B must both be present (found: ${found}).`);
  }
  const short = chains.find((chain) => chain.residues.length < minResidues);
  if (short) {
    return problemOnly(
      `Chain ${short.id} has ${String(short.residues.length)} residues; each chain needs at least ${String(minResidues)} residues.`,
    );
  }
  if (chains.some((chain) => chain.residues.length !== main.residues.length)) {
    return problemOnly(
      `All chains must be the same length (${listLengths(chains)}).`,
    );
  }
  // Integer arithmetic throughout: a float percentage (0.57 * 100 is 56.99...)
  // floors one too low, and the 95% bound is exact.
  const length = main.residues.length;
  const lowest = Math.min(...chains.map((chain) => matchCount(main, chain)));
  const percent = Math.floor((lowest * 100) / length);
  if (lowest * 100 < minIdentityPercent * length) {
    const divergent = chains.find((chain) => matchCount(main, chain) === lowest);
    return problemOnly(
      `Chain ${divergent?.id ?? "?"} is only ${String(percent)}% identical to chain A; the chains must be at least ${String(minIdentityPercent)}% identical.`,
    );
  }
  return {
    problem: null,
    summary: `${String(chains.length)} chains · ${String(length)} residues each · ${String(percent)}% identical`,
  };
}

export interface VaxpipePdbCheck {
  rejection: PickRejection | null;
  summary: string | null;
}

export async function checkVaxpipePdbFile(
  repository: Pick<WorkspaceRepository, "readTextStart">,
  path: string,
): Promise<VaxpipePdbCheck> {
  try {
    const { text, truncated } = await repository.readTextStart(
      path,
      vaxpipePdbCheckBytes,
    );
    const { problem, summary } = analyzeVaxpipePdb(text, { truncated });
    return problem
      ? {
          rejection: { title: "Unsupported structure", message: problem },
          summary: null,
        }
      : { rejection: null, summary };
  } catch (error) {
    console.error("Failed to read PDB file:", error);
    const message = formatUserFacingErrorMessage(
      error,
      "Failed to read the PDB file",
    );
    return {
      rejection: { title: "Could not read the PDB file", message },
      summary: null,
    };
  }
}
