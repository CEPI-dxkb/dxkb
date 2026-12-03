import {
  isDirectoryReference,
  parseDuResult,
  parseListPermissions,
  parseLsResult,
  parseTupleToRawObject,
  parseUploadNode,
} from "@/lib/services/workspace/adapters/parsers";

describe("workspace adapters/parsers", () => {
  describe("parseTupleToRawObject", () => {
    it("coerces null size to 0", () => {
      const list = ["file.txt", "txt", "/user/home/", "", "", "", null, {}, {}, "", "", null];
      const obj = parseTupleToRawObject(list);
      expect(obj.size).toBe(0);
    });
  });

  describe("parseLsResult", () => {
    const lsTuple = [
      "file.fa",
      "contigs",
      "/user@bvbrc/home/",
      "2026-04-01",
      "id-1",
      "user@bvbrc",
      123,
      {},
      {},
      "o",
      "n",
      "",
    ];

    it("maps tuples to WorkspaceItem for the requested path", () => {
      const raw = [{ "/user@bvbrc/home": [lsTuple] }];
      const items = parseLsResult(raw, "/user@bvbrc/home");
      expect(items).toHaveLength(1);
      expect(items[0]).toEqual(
        expect.objectContaining({
          id: "id-1",
          name: "file.fa",
          type: "contigs",
          path: "/user@bvbrc/home/file.fa",
          size: 123,
          ownerId: "user@bvbrc",
          permissions: { user: "o", global: "n" },
        }),
      );
    });

    it("populates the raw field with the legacy transport object", () => {
      const raw = [{ "/user@bvbrc/home": [lsTuple] }];
      const items = parseLsResult(raw, "/user@bvbrc/home");
      expect(items[0]?.raw).toEqual(
        expect.objectContaining({ id: "id-1", name: "file.fa" }),
      );
    });

    it("returns empty when path is missing", () => {
      expect(parseLsResult([{ "/other": [] }], "/user")).toEqual([]);
    });

    it("drops '.' and '..' directory references but keeps dot-prefixed names", () => {
      const parent = "/user@bvbrc/home/.Job-1/";
      const folderTuple = (name: string) => [
        name,
        "folder",
        parent,
        "2026-12-02T15:27:05Z",
        `id-${name}`,
        "user@bvbrc",
        0,
        {},
        { is_folder: 1 },
        "o",
        "n",
        "",
      ];
      const raw = [
        {
          "/user@bvbrc/home/.Job-1": [
            folderTuple("."),
            folderTuple(".."),
            folderTuple("raw"),
            folderTuple(".annotation"),
            folderTuple("..notes"),
          ],
        },
      ];

      const items = parseLsResult(raw, "/user@bvbrc/home/.Job-1");

      expect(items.map((item) => item.name)).toEqual([
        "raw",
        ".annotation",
        "..notes",
      ]);
    });

    it("returns empty for malformed payloads", () => {
      expect(parseLsResult(null, "/user")).toEqual([]);
      expect(parseLsResult([], "/user")).toEqual([]);
      expect(parseLsResult([{}], "/user")).toEqual([]);
    });
  });

  describe("parseListPermissions", () => {
    it("unwraps the first element", () => {
      expect(
        parseListPermissions([{ "/a": [["bob", "r"]] }]),
      ).toEqual({ "/a": [["bob", "r"]] });
    });

    it("returns {} for missing payloads", () => {
      expect(parseListPermissions([])).toEqual({});
      expect(parseListPermissions(null)).toEqual({});
    });
  });

  describe("parseUploadNode", () => {
    it("extracts link_reference at tuple[11]", () => {
      const raw = [
        [
          [
            "name",
            "type",
            "/p/",
            "t",
            "id",
            "owner",
            0,
            {},
            {},
            "o",
            "n",
            "https://shock.example/node/xyz",
          ],
        ],
      ];
      expect(parseUploadNode(raw)).toBe("https://shock.example/node/xyz");
    });

    it("returns null when link_reference is absent", () => {
      expect(parseUploadNode([[[]]])).toBeNull();
      expect(parseUploadNode(null)).toBeNull();
    });
  });

  describe("parseDuResult", () => {
    it("unwraps [[path, size, fileCount, dirCount, error]]", () => {
      expect(
        parseDuResult([
          [
            ["/a", 100, 2, 0, ""],
            ["/b", 50, 1, 0, "denied"],
          ],
        ]),
      ).toEqual([
        ["/a", 100, 2, 0, ""],
        ["/b", 50, 1, 0, "denied"],
      ]);
    });

    it("returns [] for missing payloads", () => {
      expect(parseDuResult([])).toEqual([]);
      expect(parseDuResult(null)).toEqual([]);
    });
  });

  describe("isDirectoryReference", () => {
    it("matches a '.' or '..' name or final path segment", () => {
      expect(isDirectoryReference({ name: ".", path: "/u/home/." })).toBe(true);
      expect(isDirectoryReference({ name: "..", path: "/u/home/.." })).toBe(true);
      expect(isDirectoryReference({ name: "x", path: "/u/home/./" })).toBe(true);
    });

    it("does not match ordinary or dot-prefixed names", () => {
      expect(isDirectoryReference({ name: ".hidden", path: "/u/home/.hidden" })).toBe(false);
      expect(isDirectoryReference({ name: "a.fa", path: "/u/home/a.fa" })).toBe(false);
      expect(isDirectoryReference({ name: "...", path: "/u/home/..." })).toBe(false);
    });
  });
});
