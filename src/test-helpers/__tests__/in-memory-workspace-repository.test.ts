import { InMemoryWorkspaceRepository } from "@/test-helpers/in-memory-workspace-repository";
import { WorkspaceApiError } from "@/lib/services/workspace/domain";

describe("InMemoryWorkspaceRepository", () => {
  it("lists fixture items for a directory", async () => {
    const repo = new InMemoryWorkspaceRepository({
      directories: {
        "/user@bvbrc/home": [
          { name: "a.fa", type: "contigs" },
          { name: "b", type: "folder" },
        ],
      },
    });
    const items = await repo.listDirectory({ path: "/user@bvbrc/home" });
    expect(items.map((i) => i.name)).toEqual(["a.fa", "b"]);
    expect(items[0]?.path).toBe("/user@bvbrc/home/a.fa");
  });

  it("returns WorkspaceItem with camelCase fields from fixture", async () => {
    const repo = new InMemoryWorkspaceRepository({
      directories: {
        "/user@bvbrc/home": [
          {
            name: "data.fa",
            type: "contigs",
            ownerId: "owner@bvbrc",
            createdAt: "2026-01-01T00:00:00Z",
            userPermission: "w",
            globalPermission: "n",
            size: 512,
          },
        ],
      },
    });
    const [item] = await repo.listDirectory({ path: "/user@bvbrc/home" });
    expect(item).toEqual(
      expect.objectContaining({
        name: "data.fa",
        type: "contigs",
        ownerId: "owner@bvbrc",
        createdAt: "2026-01-01T00:00:00Z",
        size: 512,
        permissions: { user: "w", global: "n" },
      }),
    );
    expect(item).not.toHaveProperty("owner_id");
    expect(item).not.toHaveProperty("creation_time");
    expect(item).not.toHaveProperty("user_permission");
  });

  it("filters listDirectory by query.type and query.name", async () => {
    const repo = new InMemoryWorkspaceRepository({
      directories: {
        "/u/home": [
          { name: "x", type: "reads" },
          { name: "y", type: "contigs" },
          { name: "yoyo", type: "reads" },
        ],
      },
    });
    const reads = await repo.listDirectory({
      path: "/u/home",
      query: { type: ["reads"] },
    });
    expect(reads.map((i) => i.name)).toEqual(["x", "yoyo"]);
    const byName = await repo.listDirectory({
      path: "/u/home",
      query: { name: "yo" },
    });
    expect(byName.map((i) => i.name)).toEqual(["yoyo"]);
  });

  it("records call history for mutations", async () => {
    const repo = new InMemoryWorkspaceRepository({
      directories: { "/u/home": [{ name: "file.fa", type: "contigs" }] },
    });
    await repo.createFolder("/u/home/new");
    await repo.delete(["/u/home/file.fa"]);
    await repo.updateObjectType("/u/home/other", "reads");
    expect(repo.calls.map((c) => c.method)).toEqual([
      "createFolder",
      "delete",
      "updateObjectType",
    ]);
  });

  it("returns permissions fixtures", async () => {
    const repo = new InMemoryWorkspaceRepository({
      permissions: { "/a": [["alice", "w"]] },
    });
    const perms = await repo.listPermissions(["/a", "/missing"]);
    expect(perms).toEqual({ "/a": [["alice", "w"]], "/missing": [] });
  });

  it("applies setPermissions to its permissions and records the call", async () => {
    const fixture = {
      "/me@bvbrc/Project": [
        ["bob@bvbrc", "r"],
        ["amy@bvbrc", "w"],
        ["global_permission", "n"],
      ] as [string, string][],
    };
    const repo = new InMemoryWorkspaceRepository({ permissions: fixture });
    const changes = {
      users: [
        { user: "bob@bvbrc", permission: "w" as const },
        { user: "amy@bvbrc", permission: "n" as const },
        { user: "cy@patricbrc.org", permission: "r" as const },
      ],
      global: "r" as const,
    };

    await repo.setPermissions("/me@bvbrc/Project/", changes);

    expect(repo.calls).toEqual([
      { method: "setPermissions", path: "/me@bvbrc/Project/", changes },
    ]);
    expect(await repo.listPermissions(["/me@bvbrc/Project"])).toEqual({
      "/me@bvbrc/Project": [
        ["bob@bvbrc", "w"],
        ["cy@patricbrc.org", "r"],
        ["global_permission", "r"],
      ],
    });
    expect(fixture["/me@bvbrc/Project"]).toHaveLength(3);
  });

  it("keeps the public flag when setPermissions leaves it null", async () => {
    const repo = new InMemoryWorkspaceRepository({
      permissions: { "/me@bvbrc/Project": [["global_permission", "r"]] },
    });

    await repo.setPermissions("/me@bvbrc/Project", {
      users: [{ user: "bob@bvbrc", permission: "r" }],
      global: null,
    });

    expect(await repo.listPermissions(["/me@bvbrc/Project"])).toEqual({
      "/me@bvbrc/Project": [
        ["bob@bvbrc", "r"],
        ["global_permission", "r"],
      ],
    });
  });

  it("throws a configured setPermissions error once, without changing anything", async () => {
    const repo = new InMemoryWorkspaceRepository({
      permissions: { "/me@bvbrc/Project": [["global_permission", "n"]] },
      errors: { setPermissions: new Error("denied") },
    });
    const changes = { users: [], global: "r" as const };

    await expect(repo.setPermissions("/me@bvbrc/Project", changes)).rejects.toThrow(
      "denied",
    );
    expect(await repo.listPermissions(["/me@bvbrc/Project"])).toEqual({
      "/me@bvbrc/Project": [["global_permission", "n"]],
    });

    await repo.setPermissions("/me@bvbrc/Project", changes);
    expect(await repo.listPermissions(["/me@bvbrc/Project"])).toEqual({
      "/me@bvbrc/Project": [["global_permission", "r"]],
    });
  });

  it("throws overwrite error when copying onto an existing destination", async () => {
    const repo = new InMemoryWorkspaceRepository({
      directories: {
        "/u/home": [
          { name: "src", type: "contigs" },
          { name: "dest", type: "contigs" },
        ],
      },
    });
    await expect(
      repo.copy({ pairs: [["/u/home/src", "/u/home/dest"]] }),
    ).rejects.toBeInstanceOf(WorkspaceApiError);
  });

  it("allows error injection", async () => {
    const repo = new InMemoryWorkspaceRepository({
      errors: { delete: new Error("boom") },
    });
    await expect(repo.delete(["/any"])).rejects.toThrow("boom");
  });

  it("searchObjects filters by type and name recursively", async () => {
    const repo = new InMemoryWorkspaceRepository({
      directories: {
        "/u@bvbrc/home": [
          { name: "sub", type: "folder" },
          { name: "top.reads", type: "reads" },
        ],
        "/u@bvbrc/home/sub": [{ name: "nested.reads", type: "reads" }],
      },
    });
    const results = await repo.searchObjects({
      username: "u",
      types: ["reads"],
    });
    expect(results.map((i) => i.name).sort()).toEqual([
      "nested.reads",
      "top.reads",
    ]);
  });

  it("searchObjects reads an empty type list as every type", async () => {
    const repo = new InMemoryWorkspaceRepository({
      directories: {
        "/u@bvbrc/home": [
          { name: "top.reads", type: "reads" },
          { name: "top.fa", type: "contigs" },
        ],
      },
    });
    const results = await repo.searchObjects({ username: "u", types: [] });
    expect(results.map((i) => i.name).sort()).toEqual(["top.fa", "top.reads"]);
  });

  it("getDownloadUrls falls back to fixture URL generator", async () => {
    const repo = new InMemoryWorkspaceRepository();
    const urls = await repo.getDownloadUrls(["/x/y/z"]);
    expect(urls[0]?.[0]).toContain("/x/y/z");
  });

  it("raw tuple id matches the listed item's id for non-first siblings", async () => {
    const repo = new InMemoryWorkspaceRepository({
      directories: {
        "/u/home": [
          { name: "first.fa", type: "contigs" },
          { name: "second.fa", type: "contigs" },
        ],
      },
    });
    const [, listed] = await repo.listDirectory({ path: "/u/home" });
    const raw = (await repo.getRaw(["/u/home/second.fa"])) as unknown[][][];
    const rawTuple = raw[0][0];
    expect(listed.id).toBe("/u/home/second.fa#1");
    expect(rawTuple[4]).toBe("/u/home/second.fa#1");
  });

  it("creates, reads, and appends legacy-compatible ID group content", async () => {
    const repo = new InMemoryWorkspaceRepository({
      directories: { "/u/home/Genome Groups": [] },
    });

    await repo.createIdGroup({
      path: "/u/home/Genome Groups",
      name: "selected",
      type: "genome_group",
      idField: "genome_id",
      ids: ["g1", "g2", "g1"],
    });
    await repo.appendToIdGroup({
      path: "/u/home/Genome Groups/selected",
      idField: "genome_id",
      ids: ["g2", "g3", "g3"],
    });

    const raw = (await repo.getRaw(["/u/home/Genome Groups/selected"], {
      metadataOnly: false,
    })) as unknown[][][];
    const entry = raw[0][0];
    expect((entry[0] as unknown[])[1]).toBe("genome_group");
    expect(JSON.parse(entry[1] as string)).toEqual({
      name: "selected",
      id_list: { genome_id: ["g1", "g2", "g3"] },
    });
    expect(repo.calls.map((call) => call.method)).toEqual([
      "createIdGroup",
      "appendToIdGroup",
      "getRaw",
    ]);
    expect(repo.calls.at(-1)).toEqual(
      expect.objectContaining({
        method: "getRaw",
        options: { metadataOnly: false },
      }),
    );
  });

  it("preserves unrelated ID lists, content fields, and metadata on append", async () => {
    const repo = new InMemoryWorkspaceRepository({
      directories: {
        "/u/home/Genome Groups": [
          {
            name: "selected",
            type: "genome_group",
            userMeta: { description: "keep me" },
            content: JSON.stringify({
              name: "selected",
              color: "blue",
              id_list: { genome_id: ["g1"], feature_id: ["f1"] },
            }),
          },
        ],
      },
    });

    await repo.appendToIdGroup({
      path: "/u/home/Genome Groups/selected",
      idField: "genome_id",
      ids: ["g2"],
    });

    const raw = (await repo.getRaw(["/u/home/Genome Groups/selected"], {
      metadataOnly: false,
    })) as unknown[][][];
    const entry = raw[0][0];
    expect((entry[0] as unknown[])[7]).toEqual({ description: "keep me" });
    expect(JSON.parse(entry[1] as string)).toEqual({
      name: "selected",
      color: "blue",
      id_list: { genome_id: ["g1", "g2"], feature_id: ["f1"] },
    });
  });

  it("reads an ID group's content, legacy base64 included", async () => {
    const content = { name: "old", id_list: { genome_id: ["g1", "g2"] } };
    const repo = new InMemoryWorkspaceRepository({
      directories: {
        "/groups": [
          { name: "old", type: "genome_group", content: btoa(JSON.stringify(content)) },
        ],
      },
    });

    await expect(repo.readIdGroup("/groups/old")).resolves.toEqual(content);
    await expect(repo.readIdGroup("/groups/missing")).rejects.toThrow(
      "Workspace ID group not found: /groups/missing",
    );
    expect(repo.calls).toEqual([
      { method: "readIdGroup", path: "/groups/old" },
      { method: "readIdGroup", path: "/groups/missing" },
    ]);
  });

  it("rejects create overwrite and malformed append without mutating content", async () => {
    // A comma-separated string is read (older groups use it); a number is not.
    const malformed = JSON.stringify({ id_list: { genome_id: 42 } });
    const repo = new InMemoryWorkspaceRepository({
      directories: {
        "/groups": [
          { name: "existing", type: "genome_group", content: malformed },
        ],
      },
    });

    await expect(
      repo.createIdGroup({
        path: "/groups",
        name: "existing",
        type: "genome_group",
        idField: "genome_id",
        ids: ["g2"],
      }),
    ).rejects.toBeInstanceOf(WorkspaceApiError);
    await expect(
      repo.appendToIdGroup({
        path: "/groups/existing",
        idField: "genome_id",
        ids: ["g2"],
      }),
    ).rejects.toThrow("id_list.genome_id must be a string array");

    const raw = (await repo.getRaw(["/groups/existing"], {
      metadataOnly: false,
    })) as unknown[][][];
    expect(raw[0][0][1]).toBe(malformed);
  });

  it("rejects delete of protected folders without recording the call or mutating fixtures", async () => {
    const repo = new InMemoryWorkspaceRepository({
      directories: {
        "/alice@bvbrc/home": [
          { name: "Genome Groups", type: "folder" },
          { name: "My Project", type: "folder" },
        ],
      },
    });

    await expect(
      repo.delete(["/alice@bvbrc/home/Genome Groups"]),
    ).rejects.toMatchObject({
      name: "ProtectedFolderError",
      protectedPaths: ["/alice@bvbrc/home/Genome Groups"],
    });

    expect(repo.calls.some((c) => c.method === "delete")).toBe(false);
    const remaining = await repo.listDirectory({ path: "/alice@bvbrc/home" });
    expect(remaining.map((i) => i.name)).toEqual([
      "Genome Groups",
      "My Project",
    ]);
  });

  it("reads a fixture's content, cut at a line end past maxBytes", async () => {
    const repo = new InMemoryWorkspaceRepository({
      directories: {
        "/user@bvbrc/home": [
          {
            name: "seqs.fa",
            type: "feature_dna_fasta",
            content: ">a\nACGT\n>b\nACGA\n",
          },
        ],
      },
    });

    await expect(
      repo.readTextStart("/user@bvbrc/home/seqs.fa", 100),
    ).resolves.toEqual({
      text: ">a\nACGT\n>b\nACGA\n",
      bytes: 16,
      truncated: false,
    });
    await expect(
      repo.readTextStart("/user@bvbrc/home/seqs.fa", 10),
    ).resolves.toEqual({ text: ">a\nACGT\n", bytes: 8, truncated: true });
    await expect(
      repo.readTextStart("/user@bvbrc/home/missing.fa", 10),
    ).rejects.toBeInstanceOf(WorkspaceApiError);
  });

  it("counts maxBytes in UTF-8 bytes, as the preview route does", async () => {
    const repo = new InMemoryWorkspaceRepository({
      directories: {
        "/user@bvbrc/home": [
          // "é" is 1 UTF-16 code unit but 2 UTF-8 bytes: 9 units, 15 bytes.
          { name: "lines.txt", type: "txt", content: "é\né\néééé\n" },
          { name: "line.txt", type: "txt", content: "ééé" },
        ],
      },
    });

    await expect(
      repo.readTextStart("/user@bvbrc/home/lines.txt", 10),
    ).resolves.toEqual({ text: "é\né\n", bytes: 6, truncated: true });
    await expect(
      repo.readTextStart("/user@bvbrc/home/lines.txt", 15),
    ).resolves.toEqual({
      text: "é\né\néééé\n",
      bytes: 15,
      truncated: false,
    });
    await expect(
      repo.readTextStart("/user@bvbrc/home/line.txt", 3),
    ).resolves.toEqual({ text: "é�", bytes: 3, truncated: true });
  });
});
