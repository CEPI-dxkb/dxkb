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
  workspaceTypeOptions,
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

describe("workspace type options", () => {
  it("lists every editable type once by plain name, in order of those names", () => {
    const options = workspaceTypeOptions("contigs");
    expect(options.map((option) => option.value).toSorted()).toEqual(
      editTypeOptions.toSorted(),
    );
    const labels = options.map((option) => option.label);
    expect(labels).toEqual(labels.toSorted((a, b) => a.localeCompare(b)));
    expect(options).toContainEqual({ value: "contigs", label: "Contigs" });
  });

  it("adds ids to the types that share a name", () => {
    const options = workspaceTypeOptions("txt");
    expect(options).toContainEqual({ value: "doc", label: "Word document (doc)" });
    expect(options).toContainEqual({ value: "docx", label: "Word document (docx)" });
  });

  it("adds the item's own type when it is not an editable one", () => {
    const options = workspaceTypeOptions("mystery_kind");
    expect(options).toHaveLength(editTypeOptions.length + 1);
    expect(options).toContainEqual({ value: "mystery_kind", label: "Mystery kind" });
    expect(workspaceTypeOptions("")).toHaveLength(editTypeOptions.length);
  });
});
