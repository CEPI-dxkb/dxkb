import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { harOverridesFor, uploadedFilenameFromHar } from "../har-overrides";
import type { JsonOverrideBodyContext } from "../../mocks/backends";

interface MinimalEntry {
  request: { method: string; url: string; postData?: { text: string } };
  response: {
    status: number;
    headers?: { name: string; value: string }[];
    content?: { text?: string };
  };
}

function buildHar(entries: MinimalEntry[]): string {
  return JSON.stringify({ log: { version: "1.2", entries } });
}

function writeHar(dir: string, name: string, entries: MinimalEntry[]): string {
  const harPath = path.join(dir, name);
  fs.writeFileSync(harPath, buildHar(entries));
  return harPath;
}

describe("harOverridesFor", () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "har-overrides-"));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("emits one override per recorded entry when URLs are unique", () => {
    const harPath = writeHar(tmpDir, "auth.har", [
      {
        request: {
          method: "GET",
          url: "http://e2e-har-replay.local/api/auth/profile",
        },
        response: { status: 200, content: { text: '{"user":null}' } },
      },
      {
        request: {
          method: "POST",
          url: "http://e2e-har-replay.local/api/auth/sign-in/email",
          postData: {
            text: '{"username":"e2e-test-user","password":"REDACTED-PASSWORD"}',
          },
        },
        response: { status: 200, content: { text: '{"user":{"id":"u1"}}' } },
      },
    ]);

    const overrides = harOverridesFor(harPath);
    expect(overrides).toHaveLength(2);
    expect(overrides[0]).toMatchObject({
      url: "/api/auth/profile",
      method: "GET",
      status: 200,
      body: '{"user":null}',
    });
    expect(overrides[1]).toMatchObject({
      url: "/api/auth/sign-in/email",
      method: "POST",
      status: 200,
      body: '{"user":{"id":"u1"}}',
    });
    // The sign-in body has no `method` field, so plain URL+method matching is
    // enough.
    expect(overrides[1].matchBody).toBeUndefined();
  });

  it("marks every override as recorded, so a replay gets no default answers", () => {
    const harPath = writeHar(tmpDir, "marked.har", [
      {
        request: { method: "GET", url: "http://e2e-har-replay.local/api/auth/profile" },
        response: { status: 200, content: { text: "{}" } },
      },
      {
        request: {
          method: "POST",
          url: "http://e2e-har-replay.local/api/services/workspace",
          postData: { text: '{"id":1,"method":"Workspace.ls","params":[]}' },
        },
        response: { status: 200, content: { text: '{"result":[]}' } },
      },
    ]);

    expect(harOverridesFor(harPath).map((o) => o.fromHar)).toEqual([true, true]);
  });

  it("fans /api/services/workspace out by JSON-RPC method via matchBody", () => {
    const harPath = writeHar(tmpDir, "workspace.har", [
      {
        request: {
          method: "POST",
          url: "http://e2e-har-replay.local/api/services/workspace",
          postData: { text: '{"id":1,"method":"Workspace.ls","params":[]}' },
        },
        response: { status: 200, content: { text: '{"result":"ls-data"}' } },
      },
      {
        request: {
          method: "POST",
          url: "http://e2e-har-replay.local/api/services/workspace",
          postData: {
            text: '{"id":1,"method":"Workspace.list_permissions","params":[]}',
          },
        },
        response: { status: 200, content: { text: '{"result":"perm-data"}' } },
      },
    ]);

    const overrides = harOverridesFor(harPath);
    expect(overrides).toHaveLength(2);

    const lsOverride = overrides.find((o) =>
      o.matchBody?.({ method: "Workspace.ls" }),
    );
    const permOverride = overrides.find((o) =>
      o.matchBody?.({ method: "Workspace.list_permissions" }),
    );
    expect(lsOverride?.body).toBe('{"result":"ls-data"}');
    expect(permOverride?.body).toBe('{"result":"perm-data"}');
    expect(lsOverride?.matchBody?.({ method: "Workspace.get" })).toBe(false);
    expect(permOverride?.matchBody?.({ method: "Workspace.get" })).toBe(false);
    expect(lsOverride?.matchBody?.(null)).toBe(false);
  });

  it("serves sequential same-key entries in HAR order via callIndex", () => {
    // Models the upload journey: two Workspace.ls calls that must each get
    // the next recorded response.
    const harPath = writeHar(tmpDir, "upload.har", [
      {
        request: {
          method: "POST",
          url: "http://e2e-har-replay.local/api/services/workspace",
          postData: { text: '{"method":"Workspace.ls","id":1}' },
        },
        response: { status: 200, content: { text: '{"result":"before"}' } },
      },
      {
        request: {
          method: "POST",
          url: "http://e2e-har-replay.local/api/services/workspace",
          postData: { text: '{"method":"Workspace.ls","id":1}' },
        },
        response: { status: 200, content: { text: '{"result":"after"}' } },
      },
    ]);

    const overrides = harOverridesFor(harPath);
    expect(overrides).toHaveLength(1);
    const body = overrides[0].body;
    if (typeof body !== "function") throw new Error("expected body function");
    const bodyFn = body as (ctx: JsonOverrideBodyContext) => unknown;
    expect(
      bodyFn({
        callIndex: 0,
        parsedBody: null,
        requestUrl: "https://example.test",
        method: "GET",
      }),
    ).toBe('{"result":"before"}');
    expect(
      bodyFn({
        callIndex: 1,
        parsedBody: null,
        requestUrl: "https://example.test",
        method: "GET",
      }),
    ).toBe('{"result":"after"}');
    expect(
      bodyFn({
        callIndex: 7,
        parsedBody: null,
        requestUrl: "https://example.test",
        method: "GET",
      }),
    ).toBe('{"result":"after"}');
  });

  it("strips sensitive headers and preserves the rest", () => {
    const harPath = writeHar(tmpDir, "headers.har", [
      {
        request: {
          method: "GET",
          url: "http://e2e-har-replay.local/api/auth/profile",
        },
        response: {
          status: 200,
          headers: [
            { name: "Set-Cookie", value: "session=secret" },
            { name: "Authentication-Info", value: "nextnonce=..." },
            { name: "Content-Type", value: "application/json" },
            { name: "X-Trace-Id", value: "abc-123" },
          ],
          content: { text: "{}" },
        },
      },
    ]);

    const headers = harOverridesFor(harPath)[0].headers ?? {};
    expect(headers).toHaveProperty("Content-Type", "application/json");
    expect(headers).toHaveProperty("X-Trace-Id", "abc-123");
    expect(headers).not.toHaveProperty("Set-Cookie");
    expect(headers).not.toHaveProperty("Authentication-Info");
  });

  // route.fulfill re-serializes the body, so recorded framing headers would
  // no longer describe it.
  it("strips hop-by-hop and body-shape headers from replayed responses", () => {
    const harPath = writeHar(tmpDir, "transport.har", [
      {
        request: {
          method: "GET",
          url: "http://e2e-har-replay.local/api/services/foo",
        },
        response: {
          status: 200,
          headers: [
            { name: "Connection", value: "keep-alive" },
            { name: "Keep-Alive", value: "timeout=5" },
            { name: "Transfer-Encoding", value: "chunked" },
            { name: "Content-Length", value: "1234" },
            { name: "Content-Encoding", value: "gzip" },
            { name: "Content-Type", value: "application/json" },
          ],
          content: { text: '{"ok":true}' },
        },
      },
    ]);

    const headers = harOverridesFor(harPath)[0].headers ?? {};
    expect(headers).toHaveProperty("Content-Type", "application/json");
    expect(headers).not.toHaveProperty("Connection");
    expect(headers).not.toHaveProperty("Keep-Alive");
    expect(headers).not.toHaveProperty("Transfer-Encoding");
    expect(headers).not.toHaveProperty("Content-Length");
    expect(headers).not.toHaveProperty("Content-Encoding");
  });

  it("uses path+search so the host placeholder is irrelevant", () => {
    // The override's URL must not pin the recorded host, since matching is by
    // `includes` against the live URL.
    const harPath = writeHar(tmpDir, "path.har", [
      {
        request: {
          method: "GET",
          url: "http://e2e-har-replay.local/api/services/app-service/jobs/job-42?include=logs&limit=5",
        },
        response: { status: 200, content: { text: '{"id":"job-42"}' } },
      },
    ]);

    // The query string survives, so a request with other parameters does not match.
    expect(harOverridesFor(harPath)[0]).toMatchObject({
      url: "/api/services/app-service/jobs/job-42?include=logs&limit=5",
      method: "GET",
    });
  });

  it("propagates non-200 status from the first entry of a group", () => {
    const harPath = writeHar(tmpDir, "error.har", [
      {
        request: {
          method: "GET",
          url: "http://e2e-har-replay.local/api/services/genome/by-ids",
        },
        response: { status: 502, content: { text: '{"error":"upstream"}' } },
      },
    ]);

    expect(harOverridesFor(harPath)[0]).toMatchObject({ status: 502 });
  });

  it("resolves relative HAR paths against e2e/fixtures/hars/", () => {
    const fixtureDir = path.join(tmpDir, "e2e/fixtures/hars");
    fs.mkdirSync(fixtureDir, { recursive: true });
    writeHar(fixtureDir, "fixture.har", [
      {
        request: {
          method: "GET",
          url: "http://e2e-har-replay.local/api/auth/profile",
        },
        response: { status: 200, content: { text: "{}" } },
      },
    ]);
    const cwd = process.cwd();
    process.chdir(tmpDir);
    try {
      const overrides = harOverridesFor("fixture.har");
      expect(overrides).toHaveLength(1);
    } finally {
      process.chdir(cwd);
    }
  });
});

describe("uploadedFilenameFromHar", () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "har-overrides-"));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("returns the basename of the Workspace.create object path", () => {
    const harPath = writeHar(tmpDir, "upload.har", [
      {
        request: {
          method: "POST",
          url: "http://e2e-har-replay.local/api/services/workspace",
          postData: { text: '{"id":1,"method":"Workspace.ls","params":[]}' },
        },
        response: { status: 200, content: { text: '{"result":[]}' } },
      },
      {
        request: {
          method: "POST",
          url: "http://e2e-har-replay.local/api/services/workspace",
          postData: {
            text: JSON.stringify({
              id: 1,
              method: "Workspace.create",
              params: [
                {
                  objects: [
                    [
                      "/e2e-test-user@bvbrc/home/.e2e-records/recorded-2026-04-28T16-22-52-740Z.txt",
                      "unspecified",
                      {},
                      "",
                    ],
                  ],
                  createUploadNodes: true,
                },
              ],
              jsonrpc: "2.0",
            }),
          },
        },
        response: { status: 200, content: { text: "{}" } },
      },
    ]);

    expect(uploadedFilenameFromHar(harPath)).toBe(
      "recorded-2026-04-28T16-22-52-740Z.txt",
    );
  });

  it("throws when no Workspace.create entry is present", () => {
    const harPath = writeHar(tmpDir, "no-upload.har", [
      {
        request: {
          method: "POST",
          url: "http://e2e-har-replay.local/api/services/workspace",
          postData: { text: '{"id":1,"method":"Workspace.ls","params":[]}' },
        },
        response: { status: 200, content: { text: '{"result":[]}' } },
      },
    ]);

    expect(() => uploadedFilenameFromHar(harPath)).toThrow(/Workspace\.create/);
  });
});
