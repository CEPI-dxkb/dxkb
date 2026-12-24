import { http, HttpResponse } from "msw";
import { server } from "@/test-helpers/msw-server";
import { jsonRpcHandler } from "@/test-helpers/jsonrpc";
import {
  HttpWorkspaceRepository,
  publicHttpWorkspaceRepository,
} from "@/lib/services/workspace/adapters/http-workspace-repository";
import { WorkspaceApiError } from "@/lib/services/workspace/domain";

function lsTuple(overrides: Partial<Record<number, unknown>> = {}) {
  const base: unknown[] = [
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
  for (const [idx, value] of Object.entries(overrides)) {
    base[Number(idx)] = value;
  }
  return base;
}

describe("HttpWorkspaceRepository", () => {
  let repository: HttpWorkspaceRepository;

  beforeEach(() => {
    repository = new HttpWorkspaceRepository();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("sends a JSON-RPC envelope with credentials", async () => {
    let body: unknown;
    let capturedHeaders: Headers | undefined;
    let capturedCredentials: RequestCredentials | undefined;
    server.use(
      http.post("/api/services/workspace", async ({ request }) => {
        body = await request.json();
        capturedHeaders = request.headers;
        capturedCredentials = request.credentials;
        return HttpResponse.json({ result: [{ "/p": [] }] });
      }),
    );

    await repository.listDirectory({ path: "/p" });

    expect(body).toEqual(
      expect.objectContaining({
        id: 1,
        jsonrpc: "2.0",
        method: "Workspace.ls",
        params: [expect.objectContaining({ paths: ["/p"] })],
      }),
    );
    expect(capturedHeaders?.get("content-type")).toBe("application/json");
    expect(capturedCredentials).toBe("include");
  });

  it("lists canonical workspace items for a directory", async () => {
    server.use(
      http.post("/api/services/workspace", () =>
        HttpResponse.json({
          result: [
            { "/user@bvbrc/home": [lsTuple({ 0: "file.fa", 4: "id-1" })] },
          ],
        }),
      ),
    );

    const items = await repository.listDirectory({ path: "/user@bvbrc/home" });
    expect(items).toHaveLength(1);
    expect(items[0]).toEqual(
      expect.objectContaining({
        id: "id-1",
        name: "file.fa",
        path: "/user@bvbrc/home/file.fa",
        type: "contigs",
        permissions: { user: "o", global: "n" },
      }),
    );
  });

  it("omits a '.' folder from a directory listing", async () => {
    server.use(
      http.post("/api/services/workspace", () =>
        HttpResponse.json({
          result: [
            {
              "/user@bvbrc/home/.Job-1": [
                lsTuple({ 0: ".", 1: "folder", 2: "/user@bvbrc/home/.Job-1/", 4: "id-dot" }),
                lsTuple({ 0: "model_1.pdb", 1: "pdb", 2: "/user@bvbrc/home/.Job-1/", 4: "id-pdb" }),
              ],
            },
          ],
        }),
      ),
    );

    const items = await repository.listDirectory({
      path: "/user@bvbrc/home/.Job-1",
    });
    expect(items.map((item) => item.name)).toEqual(["model_1.pdb"]);
  });

  it("returns permissions map from list_permissions", async () => {
    server.use(
      http.post("/api/services/workspace", () =>
        HttpResponse.json({ result: [{ "/a": [["alice", "w"]] }] }),
      ),
    );
    const perms = await repository.listPermissions(["/a"]);
    expect(perms).toEqual({ "/a": [["alice", "w"]] });
  });

  it("throws WorkspaceApiError with code when API returns an error envelope", async () => {
    server.use(
      http.post("/api/services/workspace", () =>
        HttpResponse.json({ error: { code: -32603, message: "overwrite" } }),
      ),
    );

    await expect(
      repository.copy({ pairs: [["/a", "/b"]] }),
    ).rejects.toMatchObject({
      name: "WorkspaceApiError",
      method: "Workspace.copy",
      code: -32603,
    });
  });

  it("wraps HTTP errors with apiResponse", async () => {
    server.use(
      http.post("/api/services/workspace", () =>
        HttpResponse.json({ error: "Unauthorized" }, { status: 401 }),
      ),
    );

    const error = await repository
      .listDirectory({ path: "/p" })
      .catch((err: unknown) => err);
    expect(error).toBeInstanceOf(WorkspaceApiError);
    expect(error).toMatchObject({
      message: "Unauthorized",
      method: "Workspace.ls",
      status: 401,
      apiResponse: "Unauthorized",
    });
  });

  it.each([
    ["an array", [1, 2]],
    ["a string", "ok"],
    ["null", null],
  ])("rejects a response body that is %s as a malformed JSON-RPC response", async (_label, payload) => {
    server.use(
      http.post("/api/services/workspace", () => HttpResponse.json(payload)),
    );

    const error = await repository
      .listDirectory({ path: "/p" })
      .catch((cause: unknown) => cause);

    expect(error).toBeInstanceOf(WorkspaceApiError);
    expect(error).toMatchObject({
      message: "Malformed JSON-RPC response: expected an object",
      method: "Workspace.ls",
    });
  });

  it.each([
    ["an HTML page", () => HttpResponse.html("<html>proxy error</html>")],
    ["an empty body", () => new HttpResponse(null, { status: 200 })],
  ])("rejects %s answered with HTTP 200 as a malformed response, not a parse error", async (_label, respond) => {
    server.use(http.post("/api/services/workspace", respond));

    await expect(repository.listDirectory({ path: "/p" })).rejects.toMatchObject({
      name: "WorkspaceApiError",
      message: "Malformed JSON-RPC response: expected an object",
    });
  });

  it.each([
    ["a string", "Permission denied"],
    ["an object", { message: "Permission denied", code: -32603 }],
  ])("keeps the reason of an error answered as %s with HTTP 200", async (_label, error) => {
    server.use(
      http.post("/api/services/workspace", () =>
        HttpResponse.json({ id: 1, jsonrpc: "2.0", error }),
      ),
    );

    await expect(repository.listDirectory({ path: "/p" })).rejects.toMatchObject({
      name: "WorkspaceApiError",
      message: "Permission denied",
      method: "Workspace.ls",
    });
  });

  it("rejects a read answer with neither result nor error", async () => {
    server.use(
      http.post("/api/services/workspace", () =>
        HttpResponse.json({ id: 1, jsonrpc: "2.0" }),
      ),
    );

    await expect(repository.listDirectory({ path: "/p" })).rejects.toMatchObject({
      name: "WorkspaceApiError",
      message: "Malformed JSON-RPC response: missing `result` and `error`",
      method: "Workspace.ls",
    });
  });

  it("keeps the original message when the request itself fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    server.use(
      http.post("/api/services/workspace", () => HttpResponse.error()),
    );

    const error = await repository
      .listDirectory({ path: "/p" })
      .catch((cause: unknown) => cause);

    expect(error).toBeInstanceOf(WorkspaceApiError);
    expect(error).toMatchObject({
      message: "Failed to fetch",
      method: "Workspace.ls",
    });
  });

  it("uses nested HTTP error messages when the proxy returns an error object", async () => {
    server.use(
      http.post("/api/services/workspace", () =>
        HttpResponse.json(
          { error: { code: -32603, message: "Workspace detail" } },
          { status: 500 },
        ),
      ),
    );

    await expect(
      repository.listDirectory({ path: "/p" }),
    ).rejects.toMatchObject({
      message: "Workspace detail",
      apiResponse: { code: -32603, message: "Workspace detail" },
    });
  });

  it.each([
    [502, "The BV-BRC workspace service is unavailable (HTTP 502)."],
    [503, "The BV-BRC workspace service is unavailable (HTTP 503)."],
    [504, "The BV-BRC workspace service did not respond (HTTP 504)."],
    [524, "The BV-BRC workspace service did not respond (HTTP 524)."],
    [418, "HTTP error! status: 418"],
  ])("words a %i that carries no error text", async (status, message) => {
    server.use(
      http.post(
        "/api/services/workspace",
        () => new HttpResponse("<html>Gateway</html>", { status }),
      ),
    );

    await expect(
      repository.searchObjects({ username: "user" }),
    ).rejects.toMatchObject({ message, status });
  });

  it("keeps the error text a 504 names over the status wording", async () => {
    const message =
      "The workspace service did not respond (timed out after 90 s).";
    server.use(
      http.post("/api/services/workspace", () =>
        HttpResponse.json({ error: message }, { status: 504 }),
      ),
    );

    await expect(
      repository.searchObjects({ username: "user" }),
    ).rejects.toMatchObject({ message, status: 504 });
  });

  it("allows void write methods to omit result", async () => {
    server.use(
      http.post("/api/services/workspace", () =>
        HttpResponse.json({ id: 1, jsonrpc: "2.0" }),
      ),
    );

    await expect(repository.delete(["/a"])).resolves.toBeUndefined();
  });

  it("throws ProtectedFolderError when any path is a protected sub-folder", async () => {
    let rpcCalled = false;
    server.use(
      http.post("/api/services/workspace", () => {
        rpcCalled = true;
        return HttpResponse.json({ id: 1, jsonrpc: "2.0" });
      }),
    );

    await expect(
      repository.delete([
        "/alice@bvbrc/home/My Project",
        "/alice@bvbrc/home/Genome Groups",
      ]),
    ).rejects.toMatchObject({
      name: "ProtectedFolderError",
      protectedPaths: ["/alice@bvbrc/home/Genome Groups"],
    });
    expect(rpcCalled).toBe(false);
  });

  it("sends archive_url request with camelCase translated fields", async () => {
    let body: unknown;
    server.use(
      http.post("/api/services/workspace", async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ result: ["https://s/1", 3, 4096] });
      }),
    );

    const result = await repository.getArchiveUrl({
      paths: ["/a"],
      recursive: true,
      archiveName: "out",
      archiveType: "zip",
    });
    expect(result).toEqual(["https://s/1", 3, 4096]);
    expect(body).toEqual(
      expect.objectContaining({
        method: "Workspace.get_archive_url",
        params: [
          expect.objectContaining({
            archive_name: "out",
            archive_type: "zip",
            recursive: true,
          }),
        ],
      }),
    );
  });

  it("filters searchObjects by requested types", async () => {
    server.use(
      http.post("/api/services/workspace", () =>
        HttpResponse.json({
          result: [
            {
              "/user@bvbrc/home/": [
                lsTuple({ 0: "reads.fq", 1: "reads", 4: "id-1" }),
                lsTuple({ 0: "other", 1: "contigs", 4: "id-2" }),
              ],
            },
          ],
        }),
      ),
    );

    const items = await repository.searchObjects({
      username: "user",
      types: ["reads"],
    });
    expect(items).toHaveLength(1);
    expect(items[0]?.type).toBe("reads");
  });

  it("searches a legacy @patricbrc.org user's own realm, not @bvbrc", async () => {
    let body: { params?: { paths?: string[] }[] } = {};
    server.use(
      http.post("/api/services/workspace", async ({ request }) => {
        body = (await request.json()) as typeof body;
        return HttpResponse.json({ result: [{}] });
      }),
    );

    await repository.searchObjects({ username: "legacy@patricbrc.org" });

    expect(JSON.stringify(body.params)).toContain('"/legacy@patricbrc.org/home/"');
    expect(JSON.stringify(body.params)).not.toContain("@bvbrc");
  });

  it("qualifies a bare username with @bvbrc for searchObjects", async () => {
    let body: unknown;
    server.use(
      http.post("/api/services/workspace", async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ result: [{}] });
      }),
    );

    await repository.searchObjects({ username: "user" });

    expect(JSON.stringify(body)).toContain('"/user@bvbrc/home/"');
  });

  it("omits a '.' folder from searchObjects results", async () => {
    server.use(
      http.post("/api/services/workspace", () =>
        HttpResponse.json({
          result: [
            {
              "/user@bvbrc/home/": [
                lsTuple({ 0: ".", 1: "folder", 2: "/user@bvbrc/home/", 4: "id-dot" }),
                lsTuple({ 0: "raw", 1: "folder", 2: "/user@bvbrc/home/", 4: "id-raw" }),
              ],
            },
          ],
        }),
      ),
    );

    const items = await repository.searchObjects({
      username: "user",
      types: ["folder"],
    });
    expect(items.map((item) => item.name)).toEqual(["raw"]);
  });

  it("asks the server to leave hidden folders out of a folder search", async () => {
    let body: {
      params?: { query?: { path?: { $regex: string } } }[];
    } = {};
    server.use(
      http.post("/api/services/workspace", async ({ request }) => {
        body = (await request.json()) as typeof body;
        return HttpResponse.json({ result: [{}] });
      }),
    );

    await repository.searchObjects({
      username: "user",
      types: ["folder"],
      excludeHidden: true,
    });

    expect(body.params?.[0]?.query).toEqual({
      type: ["folder"],
      name: { $regex: "^(?!\\.)" },
      path: { $regex: "^(?!\\.|.*/\\.)" },
    });
    const parentPath = new RegExp(body.params?.[0]?.query?.path?.$regex ?? "");
    expect(["", "a", "a/b.c"].every((path) => parentPath.test(path))).toBe(true);
    expect([".job", "a/.job", "a/.job/x"].some((path) => parentPath.test(path))).toBe(false);
  });

  it("creates an upload node of the requested type and returns its Shock link", async () => {
    let body: unknown;
    server.use(
      http.post("/api/services/workspace", async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({
          result: [[lsTuple({ 0: "reads.fa", 1: "aligned_dna_fasta", 11: "https://shock.example/node/abc" })]],
        });
      }),
    );

    await expect(
      repository.createUploadNode({
        directoryPath: "/user@bvbrc/home",
        filename: "reads.fa",
        type: "aligned_dna_fasta",
      }),
    ).resolves.toEqual({ linkReference: "https://shock.example/node/abc" });
    expect(body).toEqual(
      expect.objectContaining({
        method: "Workspace.create",
        params: [
          {
            objects: [["/user@bvbrc/home/reads.fa", "aligned_dna_fasta", {}, ""]],
            createUploadNodes: true,
          },
        ],
      }),
    );
  });

  it("throws when Workspace.create answers without a link_reference", async () => {
    server.use(
      http.post("/api/services/workspace", () =>
        HttpResponse.json({ result: [[lsTuple({ 11: "" })]] }),
      ),
    );

    await expect(
      repository.createUploadNode({
        directoryPath: "/user@bvbrc/home/",
        filename: "reads.fa",
        type: "unspecified",
      }),
    ).rejects.toThrow("Workspace.create did not return a Shock URL (link_reference)");
  });

  it("creates a legacy-compatible ID group without overwrite", async () => {
    let body: Record<string, unknown> = {};
    server.use(
      http.post("/api/services/workspace", async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({ id: 1, jsonrpc: "2.0" });
      }),
    );

    await repository.createIdGroup({
      path: "/user@bvbrc/home/Genome Groups/",
      name: "selected",
      type: "genome_group",
      idField: "genome_id",
      ids: ["g1", "g2", "g1"],
    });

    expect(body).toEqual(
      expect.objectContaining({
        method: "Workspace.create",
        params: [
          {
            objects: [
              [
                "/user@bvbrc/home/Genome Groups/selected",
                "genome_group",
                {},
                JSON.stringify({
                  name: "selected",
                  id_list: { genome_id: ["g1", "g2"] },
                }),
              ],
            ],
            overwrite: 0,
          },
        ],
      }),
    );
  });

  it("appends unique IDs while preserving content, type, and user metadata", async () => {
    const bodies: Record<string, unknown>[] = [];
    const metadata = [
      "selected",
      "genome_group",
      "/user@bvbrc/home/Genome Groups/",
      "2026-04-01",
      "id-1",
      "user@bvbrc",
      123,
      { description: "keep me" },
      {},
    ];
    server.use(
      http.post("/api/services/workspace", async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>;
        bodies.push(body);
        if (body.method === "Workspace.get") {
          return HttpResponse.json({
            result: [
              [
                [
                  metadata,
                  JSON.stringify({
                    name: "selected",
                    description: "content metadata",
                    id_list: {
                      genome_id: ["g1", "g2"],
                      feature_id: ["f1"],
                    },
                  }),
                ],
              ],
            ],
          });
        }
        return HttpResponse.json({ id: 1, jsonrpc: "2.0" });
      }),
    );

    await repository.appendToIdGroup({
      path: "/user@bvbrc/home/Genome Groups/selected",
      idField: "genome_id",
      ids: ["g2", "g3", "g3"],
    });

    expect(bodies[0]).toEqual(
      expect.objectContaining({
        method: "Workspace.get",
        params: [
          {
            objects: ["/user@bvbrc/home/Genome Groups/selected"],
            metadata_only: false,
          },
        ],
      }),
    );
    expect(bodies[1]).toEqual(
      expect.objectContaining({
        method: "Workspace.create",
        params: [
          {
            objects: [
              [
                "/user@bvbrc/home/Genome Groups/selected",
                "genome_group",
                { description: "keep me" },
                JSON.stringify({
                  name: "selected",
                  description: "content metadata",
                  id_list: {
                    genome_id: ["g1", "g2", "g3"],
                    feature_id: ["f1"],
                  },
                }),
              ],
            ],
            overwrite: 1,
          },
        ],
      }),
    );
  });

  it("saves a group stored as a comma-separated id string back as a list", async () => {
    const bodies: Record<string, unknown>[] = [];
    server.use(
      http.post("/api/services/workspace", async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>;
        bodies.push(body);
        if (body.method === "Workspace.get") {
          return HttpResponse.json({
            result: [
              [
                [
                  [
                    "old",
                    "genome_group",
                    "/groups/",
                    "",
                    "id",
                    "owner",
                    0,
                    {},
                    {},
                  ],
                  JSON.stringify({
                    name: "old",
                    id_list: { genome_id: "727.1572,727.1525" },
                  }),
                ],
              ],
            ],
          });
        }
        return HttpResponse.json({ id: 1, jsonrpc: "2.0" });
      }),
    );

    await repository.appendToIdGroup({
      path: "/groups/old",
      idField: "genome_id",
      ids: ["727.1525", "727.1554"],
    });

    expect(bodies[1]).toEqual(
      expect.objectContaining({
        method: "Workspace.create",
        params: [
          expect.objectContaining({
            objects: [
              [
                "/groups/old",
                "genome_group",
                {},
                JSON.stringify({
                  name: "old",
                  id_list: {
                    genome_id: ["727.1572", "727.1525", "727.1554"],
                  },
                }),
              ],
            ],
          }),
        ],
      }),
    );
  });

  it("refuses to overwrite an ID group with malformed content", async () => {
    const methods: unknown[] = [];
    server.use(
      http.post("/api/services/workspace", async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>;
        methods.push(body.method);
        return HttpResponse.json({
          result: [
            [
              [
                [
                  "bad",
                  "genome_group",
                  "/groups/",
                  "",
                  "id",
                  "owner",
                  0,
                  {},
                  {},
                ],
                JSON.stringify({ id_list: { genome_id: ["g1", 2] } }),
              ],
            ],
          ],
        });
      }),
    );

    await expect(
      repository.appendToIdGroup({
        path: "/groups/bad",
        idField: "genome_id",
        ids: ["g2"],
      }),
    ).rejects.toThrow("id_list.genome_id must be a string array");
    expect(methods).toEqual(["Workspace.get"]);
  });

  it("preserves backend failures from ID group creation", async () => {
    server.use(
      http.post("/api/services/workspace", () =>
        HttpResponse.json({ error: { code: -32603, message: "Group exists" } }),
      ),
    );

    await expect(
      repository.createIdGroup({
        path: "/groups",
        name: "existing",
        type: "genome_group",
        idField: "genome_id",
        ids: ["g1"],
      }),
    ).rejects.toMatchObject({ message: "Group exists", code: -32603 });
  });

  describe("readIdGroup", () => {
    const content = { name: "g", id_list: { genome_id: ["g1", "g2"] } };

    it("reads the group's content with Workspace.get", async () => {
      const { handler, calls } = jsonRpcHandler("/api/services/workspace", {
        "Workspace.get": [[[["g", "genome_group"], JSON.stringify(content)]]],
      });
      server.use(handler);

      await expect(repository.readIdGroup("/user@bvbrc/home/g")).resolves.toEqual(content);
      expect(calls.map((call) => call.params)).toEqual([
        [{ objects: ["/user@bvbrc/home/g"], metadata_only: false }],
      ]);
    });

    it.each([
      ["base64-encoded content", [[["meta", btoa(JSON.stringify(content))]]]],
      ["content stored as an object", [[["meta", content]]]],
      ["an index-keyed entry", [[{ 0: ["meta", JSON.stringify(content)] }]]],
      ["a { metadata, data } entry", [[{ metadata: "meta", data: JSON.stringify(content) }]]],
      ["a { data } entry", [[{ data: JSON.stringify(content) }]]],
      ["a path-keyed container", [{ "/user@bvbrc/home/g": [["meta", JSON.stringify(content)]] }]],
      ["a path-keyed { metadata, data } container", [{ "/user@bvbrc/home/g": { metadata: "meta", data: content } }]],
    ])("accepts the legacy answer shape of %s", async (_label, result) => {
      server.use(jsonRpcHandler("/api/services/workspace", { "Workspace.get": result }).handler);

      await expect(repository.readIdGroup("/user@bvbrc/home/g")).resolves.toEqual(content);
    });

    it.each([
      ["no object", [null]],
      ["an empty path-keyed container", [{}]],
    ])("rejects an answer with %s", async (_label, result) => {
      server.use(jsonRpcHandler("/api/services/workspace", { "Workspace.get": result }).handler);

      await expect(repository.readIdGroup("/user@bvbrc/home/g")).rejects.toThrow(
        "Workspace.get returned an invalid ID group response",
      );
    });

    it("passes the caller's signal to the request", async () => {
      const controller = new AbortController();
      server.use(
        http.post("/api/services/workspace", async ({ request }) => {
          controller.abort();
          await new Promise<void>((resolve) => {
            if (request.signal.aborted) resolve();
            request.signal.addEventListener("abort", () => { resolve(); });
          });
          return HttpResponse.json({ result: [] });
        }),
      );

      await expect(
        repository.readIdGroup("/user@bvbrc/home/g", { signal: controller.signal }),
      ).rejects.toBeInstanceOf(WorkspaceApiError);
      expect(console.error).not.toHaveBeenCalled();
    });
  });

  it("reads the start of a file through the preview route", async () => {
    let requested: URL | undefined;
    server.use(
      http.get("/api/workspace/preview/*", ({ request }) => {
        requested = new URL(request.url);
        return new HttpResponse(">a\nACGT\n", {
          headers: { "X-Truncated": "true" },
        });
      }),
    );

    await expect(
      repository.readTextStart("/user@bvbrc/home/My Files/seqs.fa", 1024),
    ).resolves.toEqual({ text: ">a\nACGT\n", bytes: 8, truncated: true });
    expect(requested?.pathname).toBe(
      "/api/workspace/preview/user@bvbrc/home/My%20Files/seqs.fa",
    );
    expect(requested?.searchParams.get("maxBytes")).toBe("1024");
  });

  it("reports a whole file as not truncated", async () => {
    server.use(
      http.get("/api/workspace/preview/*", () => new HttpResponse(">a\nAC\n")),
    );

    await expect(
      repository.readTextStart("/user@bvbrc/home/seqs.fa", 1024),
    ).resolves.toEqual({ text: ">a\nAC\n", bytes: 6, truncated: false });
  });

  it("counts a byte-order mark the decoded text drops", async () => {
    server.use(
      http.get(
        "/api/workspace/preview/*",
        () => new HttpResponse(new Uint8Array([0xef, 0xbb, 0xbf, 0x61, 0x0a])),
      ),
    );

    await expect(
      repository.readTextStart("/user@bvbrc/home/a.csv", 1024),
    ).resolves.toEqual({ text: "a\n", bytes: 5, truncated: false });
  });

  it("counts the bytes sent, not the decoded text, for a byte that is not UTF-8", async () => {
    server.use(
      http.get(
        "/api/workspace/preview/*",
        () => new HttpResponse(new Uint8Array([0x61, 0xe9, 0x0a])),
      ),
    );

    await expect(
      repository.readTextStart("/user@bvbrc/home/a.csv", 1024),
    ).resolves.toEqual({ text: "a\uFFFD\n", bytes: 3, truncated: false });
  });

  it("keeps the preview route's error message", async () => {
    server.use(
      http.get("/api/workspace/preview/*", () =>
        HttpResponse.json(
          { error: "Failed to fetch file content from storage" },
          { status: 502 },
        ),
      ),
    );

    const read = repository.readTextStart("/user@bvbrc/home/seqs.fa", 1024);
    await expect(read).rejects.toBeInstanceOf(WorkspaceApiError);
    await expect(read).rejects.toThrow(
      "Failed to fetch file content from storage",
    );
  });

  describe("write wire formats", () => {
    it("createFolder sends the Workspace.create Directory tuple", async () => {
      const { handler, calls } = jsonRpcHandler("/api/services/workspace", {
        "Workspace.create": [],
      });
      server.use(handler);

      await repository.createFolder("/u@bvbrc/home/new");

      expect(calls[0].method).toBe("Workspace.create");
      expect(calls[0].params).toEqual([
        { objects: [["/u@bvbrc/home/new", "Directory"]] },
      ]);
    });

    it("delete defaults force and deleteDirectories to true", async () => {
      const { handler, calls } = jsonRpcHandler("/api/services/workspace", {
        "Workspace.delete": [],
      });
      server.use(handler);

      await repository.delete(["/u@bvbrc/home/a"]);
      await repository.delete(["/u@bvbrc/home/b"], {
        force: false,
        deleteDirectories: false,
      });

      expect(calls[0].method).toBe("Workspace.delete");
      expect(calls[0].params).toEqual([
        { objects: ["/u@bvbrc/home/a"], force: true, deleteDirectories: true },
      ]);
      expect(calls[1].params).toEqual([
        { objects: ["/u@bvbrc/home/b"], force: false, deleteDirectories: false },
      ]);
    });

    it("updateObjectType sends Workspace.update_metadata with an empty meta", async () => {
      const { handler, calls } = jsonRpcHandler("/api/services/workspace", {
        "Workspace.update_metadata": [],
      });
      server.use(handler);

      await repository.updateObjectType("/u@bvbrc/home/f", "reads");

      expect(calls[0].method).toBe("Workspace.update_metadata");
      expect(calls[0].params).toEqual([
        { objects: [["/u@bvbrc/home/f", {}, "reads"]] },
      ]);
    });
  });

  describe("setPermissions", () => {
    it("sends the user changes and the public flag in one Workspace.set_permissions call", async () => {
      const { handler, calls } = jsonRpcHandler("/api/services/workspace", {
        "Workspace.set_permissions": [],
      });
      server.use(handler);

      await repository.setPermissions("/me@bvbrc/Project", {
        users: [
          { user: "bob@bvbrc", permission: "w" },
          { user: "amy@bvbrc", permission: "n" },
        ],
        global: "r",
      });

      expect(calls[0].method).toBe("Workspace.set_permissions");
      expect(calls[0].params).toEqual([
        {
          path: "/me@bvbrc/Project",
          permissions: [
            ["bob@bvbrc", "w"],
            ["amy@bvbrc", "n"],
          ],
          new_global_permission: "r",
        },
      ]);
    });

    it("omits new_global_permission when the public flag is untouched", async () => {
      const { handler, calls } = jsonRpcHandler("/api/services/workspace", {
        "Workspace.set_permissions": [],
      });
      server.use(handler);

      await repository.setPermissions("/me@bvbrc/Project", {
        users: [{ user: "bob@bvbrc", permission: "r" }],
        global: null,
      });
      await repository.setPermissions("/me@bvbrc/Project", {
        users: [],
        global: "n",
      });

      expect(calls[0].params).toEqual([
        {
          path: "/me@bvbrc/Project",
          permissions: [["bob@bvbrc", "r"]],
        },
      ]);
      expect(calls[1].params).toEqual([
        { path: "/me@bvbrc/Project", permissions: [], new_global_permission: "n" },
      ]);
    });

    it("accepts a reply without a result", async () => {
      server.use(
        http.post("/api/services/workspace", () =>
          HttpResponse.json({ id: 1, jsonrpc: "2.0" }),
        ),
      );

      await expect(
        repository.setPermissions("/me@bvbrc/Project", {
          users: [],
          global: "r",
        }),
      ).resolves.toBeUndefined();
    });

    it("throws the backend's full message", async () => {
      vi.spyOn(console, "error").mockImplementation(() => undefined);
      server.use(
        http.post("/api/services/workspace", () =>
          HttpResponse.json(
            {
              error: "BV-BRC API error: 500 Internal Server Error",
              apiResponse: {
                code: -32603,
                message: "_ERROR_Can only set permissions on top-level folders!_",
              },
            },
            { status: 500 },
          ),
        ),
      );

      const failure = repository.setPermissions("/me@bvbrc/Project/sub", {
        users: [{ user: "bob@bvbrc", permission: "r" }],
        global: null,
      });
      await expect(failure).rejects.toBeInstanceOf(WorkspaceApiError);
      await expect(failure).rejects.toThrow(
        "_ERROR_Can only set permissions on top-level folders!_",
      );
    });
  });

  it("publicHttpWorkspaceRepository posts to /api/workspace/public", async () => {
    const { handler, calls } = jsonRpcHandler("/api/workspace/public", {
      "Workspace.ls": [{ "/p": [] }],
    });
    server.use(handler);

    await publicHttpWorkspaceRepository.listDirectory({ path: "/p" });

    expect(calls).toHaveLength(1);
    expect(calls[0].method).toBe("Workspace.ls");
  });
});
