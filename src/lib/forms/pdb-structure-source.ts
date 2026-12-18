import { z } from "zod";

import { isPdbId } from "@/lib/protein-structure-view/mode";

/** Form-only: picks which of the PDB ID or the PDB file is sent; never submitted. */
export const pdbSourceSchema = z.enum(["pdb_id", "pdb_file"]);
export type PdbSource = z.infer<typeof pdbSourceSchema>;

export type PdbFileKey = "pdb" | "pdb_file";

export type PdbSourceValues<K extends PdbFileKey> = {
  pdb_source: PdbSource;
  pdb_id: string;
} & Record<K, string>;

export function addPdbSourceIssues<K extends PdbFileKey>(
  data: PdbSourceValues<K>,
  ctx: z.RefinementCtx,
  { fileKey }: { fileKey: K },
) {
  if (data.pdb_source === "pdb_id") {
    const pdbId = data.pdb_id.trim();
    if (!pdbId) {
      ctx.addIssue({
        code: "custom",
        message: "PDB ID is required",
        path: ["pdb_id"],
      });
    } else if (!isPdbId(pdbId)) {
      ctx.addIssue({
        code: "custom",
        message:
          "PDB ID must be 4 characters: a digit followed by 3 letters or digits, for example 1UBQ",
        path: ["pdb_id"],
      });
    }
  } else if (!data[fileKey].trim()) {
    ctx.addIssue({
      code: "custom",
      message: "PDB file is required",
      path: [fileKey],
    });
  }
}
