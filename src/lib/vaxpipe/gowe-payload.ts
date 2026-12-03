import { z } from "zod";

import type { VaxpipeRunParams } from "@/lib/forms/(protein-tools)/vaxpipe/vaxpipe-form-schema";

/** A CWL `File` or `Directory` input as GoWe wants it. */
export interface GoweFileInput {
  class: "File" | "Directory";
  location: string;
  basename?: string;
  nameroot?: string;
  nameext?: string;
}

export interface GoweSubmissionPayload {
  workflow_id: string;
  inputs: Record<string, unknown>;
  labels: Record<string, string>;
  output_destination: string;
}

/**
 * The 11 fixed pipeline assets of `cwl/workflows/vaxpipe.cwl`: Rosetta protocol
 * XMLs, resfiles, the symmetry script, `perl_lib` and the ESM2 weights. They are
 * the legacy UI's host paths on the compute machine, because the workflow does
 * not carry them as CWL defaults yet (backend gap C16). GoWe cannot check a path
 * before a run, so a wrong one fails at submit time; a deployment whose paths
 * differ overrides them with `VAXPIPE_GOWE_FIXTURES`.
 */
export const defaultVaxpipeFixtures: Record<string, GoweFileInput> = {
  symmetry_script: {
    class: "File",
    location:
      "file:///home/wilke/Development/vaxpipe/input_files/symmetry/make_symmdef_file.pl",
  },
  perl_lib: {
    class: "Directory",
    location: "file:///scout/vaxpipe-work/cwl-preprocess/perllib",
  },
  esm_run_protocol: {
    class: "File",
    location:
      "file:///home/wilke/Development/vaxpipe/input_files/esm/run_esm_and_save.xml",
  },
  esm_sample_protocol: {
    class: "File",
    location:
      "file:///home/wilke/Development/vaxpipe/input_files/esm/sample_mutations.xml",
  },
  esm_resfile: {
    class: "File",
    location:
      "file:///home/wilke/Development/vaxpipe/input_files/esm/resfile.resfile",
  },
  esm_model: {
    class: "Directory",
    location:
      "file:///local_databases/esm/ML_graphs/tensorflow_graphs/ESM/esm2_t33_650M_UR50D",
  },
  pmpnn_run_protocol: {
    class: "File",
    location:
      "file:///home/wilke/Development/vaxpipe/input_files/pmpnn/run_mpnn_and_save.xml",
  },
  pmpnn_sample_protocol: {
    class: "File",
    location:
      "file:///home/wilke/Development/vaxpipe/input_files/pmpnn/sample_mutations.xml",
  },
  pmpnn_resfile: {
    class: "File",
    location:
      "file:///home/wilke/Development/vaxpipe/input_files/pmpnn/resfile.resfile",
  },
  indes_protocol: {
    class: "File",
    location:
      "file:///home/wilke/Development/vaxpipe/input_files/interface-design/sym_design.xml",
  },
  design_protocol: {
    class: "File",
    location:
      "file:///home/wilke/Development/vaxpipe/input_files/validate/design.v02.xml",
  },
};

const fixtureOverrideSchema = z.record(
  z.string(),
  z.object({
    class: z.enum(["File", "Directory"]),
    location: z.string().min(1),
  }),
);

/**
 * The fixtures with the deployment's override (a JSON object from
 * `VAXPIPE_GOWE_FIXTURES`) merged over them key by key. A malformed override
 * throws instead of falling back: defaults that point somewhere else would
 * submit a run against the wrong assets.
 */
export function vaxpipeFixtures(
  override: string | undefined,
): Record<string, GoweFileInput> {
  if (!override?.trim()) return defaultVaxpipeFixtures;
  let parsed: unknown;
  try {
    parsed = JSON.parse(override);
  } catch {
    throw new Error("VAXPIPE_GOWE_FIXTURES is not valid JSON");
  }
  const result = fixtureOverrideSchema.safeParse(parsed);
  if (!result.success) {
    throw new Error(
      'VAXPIPE_GOWE_FIXTURES must map input names to {"class": "File" | "Directory", "location": "..."}',
    );
  }
  // An unknown key would be sent to the workflow as an extra input, and a typo
  // of a real one would leave that fixture on its default without a word.
  const validNames = Object.keys(defaultVaxpipeFixtures);
  const unknown = Object.keys(result.data).filter(
    (name) => !validNames.includes(name),
  );
  if (unknown.length > 0) {
    throw new Error(
      `VAXPIPE_GOWE_FIXTURES has unknown input names: ${unknown.join(", ")}. Valid names: ${validNames.join(", ")}`,
    );
  }
  return { ...defaultVaxpipeFixtures, ...result.data };
}

/**
 * GoWe does not derive a File's `basename`, `nameroot` and `nameext` from its
 * `location`, and the workflow reads `$(self.nameroot)`, so a bare
 * `{class, location}` kills the run at `make_symmdef_file1`. Per the CWL spec
 * they are derived from the location, so stating them is always safe.
 */
export function withDerivedNames(entry: GoweFileInput): GoweFileInput {
  if (entry.basename) return entry;
  const basename = entry.location.split("/").filter(Boolean).pop() ?? "";
  if (!basename) return entry;
  if (entry.class === "Directory") return { ...entry, basename };
  const dot = basename.lastIndexOf(".");
  // A leading dot is part of the name (".bashrc"), not an extension.
  return {
    ...entry,
    basename,
    nameroot: dot > 0 ? basename.slice(0, dot) : basename,
    nameext: dot > 0 ? basename.slice(dot) : "",
  };
}

/** `/user@bvbrc/home/x.pdb` as the `ws://` location GoWe reads from the BV-BRC workspace. */
export function workspaceUri(path: string): string {
  const trimmed = path.trim().replace(/\/+$/, "");
  return `ws://${trimmed.startsWith("/") ? "" : "/"}${trimmed}`;
}

/**
 * The GoWe submission for one run: the form's values, the fixed assets, a label
 * for finding the run again, and the folder the outputs are delivered into.
 * Seeds and modes are sent explicitly so the submission record alone answers
 * "what parameters were used".
 */
export function buildVaxpipeGoweSubmission(options: {
  params: VaxpipeRunParams;
  workflowId: string;
  fixtures: Record<string, GoweFileInput>;
}): GoweSubmissionPayload {
  const { params, workflowId, fixtures } = options;
  return {
    workflow_id: workflowId,
    inputs: {
      structure: withDerivedNames({
        class: "File",
        location: workspaceUri(params.structure),
      }),
      sample: params.sample,
      iterations: params.iterations,
      mutations: params.mutations,
      nstruct: params.nstruct,
      variants: params.variants,
      chain: params.chain,
      relax_seed: params.relax_seed,
      seed_offset: params.seed_offset,
      control_seed: params.control_seed,
      mutation_list_mode: params.mutation_list_mode,
      control_mode: params.control_mode,
      ...Object.fromEntries(
        Object.entries(fixtures).map(([name, entry]) => [
          name,
          withDerivedNames(entry),
        ]),
      ),
    },
    labels: { sample: params.sample, app: "dxkb" },
    output_destination: workspaceUri(
      `${params.output_path.replace(/\/+$/, "")}/${params.output_file}`,
    ),
  };
}
