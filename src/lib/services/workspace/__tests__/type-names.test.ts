import {
  editTypeOptions,
  knownUploadTypes,
  otherWorkspaceObjectTypes,
  viewableTypes,
} from "@/lib/services/workspace/types";
import {
  workspaceTypeInfo,
  workspaceTypeKind,
  workspaceTypeName,
} from "@/lib/services/workspace/type-names";

describe("workspace type names", () => {
  it("names every type the app knows", () => {
    const known = [
      ...Object.keys(knownUploadTypes),
      ...otherWorkspaceObjectTypes,
      ...viewableTypes,
      ...editTypeOptions,
      "directory",
    ];
    expect(
      known.filter((type) => !Object.hasOwn(workspaceTypeInfo, type)),
    ).toEqual([]);
  });

  it.each([
    ["aligned_protein_fasta", "Protein alignment", "alignment"],
    ["job_result", "Job result", "job"],
    ["Folder", "Folder", "folder"],
    ["genome_group", "Genome group", "group"],
    ["contigs", "Contigs", "sequence"],
    ["pdb", "Protein structure", "structure"],
    ["csv", "CSV table", "neutral"],
    ["some_new_type", "Some new type", "neutral"],
    ["", "File", "neutral"],
  ])("%s reads %s (%s)", (type, name, kind) => {
    expect(workspaceTypeName(type)).toBe(name);
    expect(workspaceTypeKind(type)).toBe(kind);
  });
});
