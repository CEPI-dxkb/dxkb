import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { assertNoSensitiveData, sanitizeHar } from "../record-har";

interface MinimalEntry {
  request: {
    method: string;
    url: string;
    headers?: { name: string; value: string }[];
    postData?: { text: string };
  };
  response: {
    status: number;
    headers?: { name: string; value: string }[];
    content?: { text?: string };
    redirectURL?: string;
    cookies?: unknown[];
  };
}

// `indent` mirrors `sanitizeHar`, which rewrites the HAR with
// `JSON.stringify(…, 2)`; the guard sees that pretty-printed form.
function buildHar(entries: MinimalEntry[], indent?: number): string {
  return JSON.stringify({ log: { version: "1.2", entries } }, null, indent);
}

function writeHar(
  dir: string,
  name: string,
  entries: MinimalEntry[],
  indent?: number,
): string {
  const harPath = path.join(dir, name);
  fs.writeFileSync(harPath, buildHar(entries, indent));
  return harPath;
}

function entryWith(parts: {
  requestHeaders?: { name: string; value: string }[];
  responseHeaders?: { name: string; value: string }[];
  requestBody?: string;
  responseBody?: string;
}): MinimalEntry {
  return {
    request: {
      method: "POST",
      url: "https://p3.theseed.test/services/example",
      headers: parts.requestHeaders,
      postData:
        parts.requestBody === undefined
          ? undefined
          : { text: parts.requestBody },
    },
    response: {
      status: 200,
      headers: parts.responseHeaders,
      content:
        parts.responseBody === undefined
          ? undefined
          : { text: parts.responseBody },
    },
  };
}

describe("sanitizeHar", () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "record-har-"));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("replaces plain credentials, emails, and the recorded origin", () => {
    const harPath = writeHar(tmpDir, "plain.har", [
      {
        request: {
          method: "POST",
          url: "http://localhost:3010/api/auth/sign-in",
          postData: {
            text: '{"username":"liveuser","password":"livepass","email":"someone@example.org"}',
          },
        },
        response: {
          status: 200,
          redirectURL: "http://localhost:3010/workspace/liveuser/home",
          content: { text: '{"ok":true}' },
        },
      },
    ]);

    sanitizeHar(harPath, "liveuser", "livepass", "http://localhost:3010");

    const out = fs.readFileSync(harPath, "utf8");
    expect(out).not.toContain("liveuser");
    expect(out).not.toContain("livepass");
    expect(out).not.toContain("someone@example.org");
    expect(out).not.toContain("http://localhost:3010");
    expect(out).toContain("e2e-test-user");
    expect(out).toContain("REDACTED-PASSWORD");
    expect(out).toContain("e2e@example.com");
  });

  // Regression: scrubbing after stringify missed credentials containing `"`,
  // which JSON.stringify escapes.
  it("scrubs credentials that contain JSON-escaped characters", () => {
    const trickyPassword = 'pa$$"word\\with\\slash';
    const trickyUser = 'odd"name';
    const harPath = writeHar(tmpDir, "escaped.har", [
      {
        request: {
          method: "POST",
          url: "http://localhost:3010/api/auth/sign-in",
          postData: {
            text: `body-with-creds: user=${trickyUser} pwd=${trickyPassword}`,
          },
        },
        response: {
          status: 200,
          content: { text: `echo: ${trickyUser} :: ${trickyPassword}` },
        },
      },
    ]);

    sanitizeHar(harPath, trickyUser, trickyPassword, "http://localhost:3010");

    const out = fs.readFileSync(harPath, "utf8");
    expect(out).not.toContain(trickyPassword);
    expect(out).not.toContain(JSON.stringify(trickyPassword).slice(1, -1));
    expect(out).not.toContain(trickyUser);
    expect(out).not.toContain(JSON.stringify(trickyUser).slice(1, -1));
    expect(out).toContain("REDACTED-PASSWORD");
    expect(out).toContain("e2e-test-user");
  });

  it("strips sensitive headers and clears response cookies", () => {
    const harPath = writeHar(tmpDir, "headers.har", [
      {
        request: {
          method: "GET",
          url: "http://localhost:3010/api/auth/profile",
          headers: [
            {
              name: "Cookie",
              value: "bvbrc_token=abc|sig=deadbeefdeadbeefdeadbeefdeadbeef",
            },
            { name: "X-Trace-Id", value: "trace-123" },
          ],
        },
        response: {
          status: 200,
          headers: [
            {
              name: "Set-Cookie",
              value: "bvbrc_token=abc|sig=deadbeefdeadbeefdeadbeefdeadbeef",
            },
            { name: "Authentication-Info", value: "nextnonce=..." },
            { name: "Content-Type", value: "application/json" },
          ],
          content: { text: "{}" },
          cookies: [{ name: "bvbrc_token", value: "abc" }],
        },
      },
    ]);

    sanitizeHar(harPath, "liveuser", "livepass", "http://localhost:3010");

    const har = JSON.parse(fs.readFileSync(harPath, "utf8")) as {
      log: { entries: MinimalEntry[] };
    };
    const entry = har.log.entries[0];
    const requestHeaderNames = (entry.request.headers ?? []).map((h) =>
      h.name.toLowerCase(),
    );
    const responseHeaderNames = (entry.response.headers ?? []).map((h) =>
      h.name.toLowerCase(),
    );
    expect(requestHeaderNames).not.toContain("cookie");
    expect(requestHeaderNames).toContain("x-trace-id");
    expect(responseHeaderNames).not.toContain("set-cookie");
    expect(responseHeaderNames).not.toContain("authentication-info");
    expect(responseHeaderNames).toContain("content-type");
    expect(entry.response.cookies).toEqual([]);
  });

  it("refuses a Bearer token that survives in a request body", () => {
    const harPath = writeHar(tmpDir, "body-token.har", [
      entryWith({
        requestBody: JSON.stringify({ Authorization: "Bearer abc123def456" }),
      }),
    ]);

    expect(() => {
      sanitizeHar(harPath, "liveuser", "livepass", "http://localhost:3010");
    }).toThrow(/Authorization: Bearer token appears in HAR/);
    expect(fs.existsSync(harPath)).toBe(false);
  });

  it("strips a Bearer Authorization header before the guard runs", () => {
    const harPath = writeHar(tmpDir, "header-token.har", [
      entryWith({
        requestHeaders: [
          { name: "Authorization", value: "Bearer abc123def456" },
          { name: "X-Trace-Id", value: "trace-123" },
        ],
      }),
    ]);

    sanitizeHar(harPath, "liveuser", "livepass", "http://localhost:3010");

    const out = fs.readFileSync(harPath, "utf8");
    expect(out).not.toContain("abc123def456");
    expect(out).toContain("trace-123");
  });
});

describe("assertNoSensitiveData", () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "assert-har-"));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("detects credentials in their JSON-escaped on-disk form", () => {
    const trickyPassword = 'pa$$"word';
    // A leaked credential appears JSON-escaped, as written by JSON.stringify.
    const harPath = path.join(tmpDir, "leaked.har");
    fs.writeFileSync(
      harPath,
      JSON.stringify({
        log: { entries: [{ note: `leak:${trickyPassword}` }] },
      }),
    );

    expect(() => {
      assertNoSensitiveData(harPath, "", trickyPassword);
    }).toThrow(/live password appears in HAR/);
    expect(fs.existsSync(harPath)).toBe(false);
  });

  it("detects BV-BRC-shaped session tokens", () => {
    const harPath = path.join(tmpDir, "token.har");
    fs.writeFileSync(
      harPath,
      '{"x":"un=foo|sig=deadbeefdeadbeefdeadbeefdeadbeef"}',
    );
    expect(() => {
      assertNoSensitiveData(harPath, "", "");
    }).toThrow(/sig=<hex>/);
  });

  describe("Bearer tokens", () => {
    const bearerViolation = /Authorization: Bearer token appears in HAR/;

    // Compact is how Playwright writes a HAR; indent 2 is how `sanitizeHar`
    // rewrites it. The guard sees either, so each case runs under both.
    const harFormats: [string, number | undefined][] = [
      ["compact", undefined],
      ["indent 2", 2],
    ];

    // A pretty-printed JSON document with a real newline between the colon and
    // the value. Encoded into a string of another JSON document, the newline
    // is stored as `\n` with one more backslash per level of nesting.
    const innerWithNewline = '{"Authorization":\n  "Bearer abc123def456"}';

    const refusedHars: [string, MinimalEntry][] = [
      [
        "a request header pair",
        entryWith({
          requestHeaders: [
            { name: "Authorization", value: "Bearer abc123def456" },
          ],
        }),
      ],
      [
        "a response header pair",
        entryWith({
          responseHeaders: [
            { name: "Authorization", value: "Bearer abc123def456" },
          ],
        }),
      ],
      [
        "a header pair with the value key first",
        entryWith({
          requestHeaders: [
            // Key order is not part of the HAR contract; value before name.
            { value: "Bearer abc123def456", name: "Authorization" },
          ],
        }),
      ],
      [
        "a lowercase header pair",
        entryWith({
          requestHeaders: [
            { name: "authorization", value: "bearer abc123def456" },
          ],
        }),
      ],
      [
        "a Proxy-Authorization header pair",
        entryWith({
          requestHeaders: [
            { name: "Proxy-Authorization", value: "Bearer abc123def456" },
          ],
        }),
      ],
      [
        "a JSON request body",
        entryWith({
          requestBody: JSON.stringify({ Authorization: "Bearer abc123def456" }),
        }),
      ],
      [
        "a nested, pretty-printed JSON request body",
        entryWith({
          requestBody: JSON.stringify(
            { headers: { Authorization: "Bearer abc123def456" } },
            null,
            2,
          ),
        }),
      ],
      [
        "a JSON response body",
        entryWith({
          responseBody: JSON.stringify({ Authorization: "Bearer abc123def456" }),
        }),
      ],
      [
        "a lowercase JSON body key",
        entryWith({
          responseBody: JSON.stringify({ authorization: "bearer abc123def456" }),
        }),
      ],
      [
        "a JSON string inside a JSON body (double-escaped)",
        entryWith({
          requestBody: JSON.stringify({
            payload: JSON.stringify({ Authorization: "Bearer abc123def456" }),
          }),
        }),
      ],
      [
        "a pretty-printed JSON string inside a JSON body (escaped newline at depth 2)",
        entryWith({
          requestBody: JSON.stringify({ payload: innerWithNewline }),
        }),
      ],
      [
        "a pretty-printed JSON string inside a JSON body (escaped newline at depth 3)",
        entryWith({
          requestBody: JSON.stringify({
            outer: JSON.stringify({ payload: innerWithNewline }),
          }),
        }),
      ],
    ];

    describe.each(harFormats)("%s", (_format, indent) => {
      it.each(refusedHars)(
        "refuses and deletes a HAR with %s",
        (_label, entry) => {
          const harPath = writeHar(tmpDir, "bearer.har", [entry], indent);
          expect(() => {
            assertNoSensitiveData(harPath, "", "");
          }).toThrow(bearerViolation);
          expect(fs.existsSync(harPath)).toBe(false);
        },
      );
    });

    const acceptedHars: [string, MinimalEntry][] = [
      [
        "a Basic Authorization header",
        entryWith({
          requestHeaders: [
            { name: "Authorization", value: "Basic dXNlcjpwYXNz" },
          ],
        }),
      ],
      [
        "a WWW-Authenticate challenge",
        entryWith({
          responseHeaders: [
            { name: "WWW-Authenticate", value: 'Bearer realm="api"' },
          ],
        }),
      ],
      [
        "Authorization listed in Access-Control-Allow-Headers",
        entryWith({
          responseHeaders: [
            {
              name: "Access-Control-Allow-Headers",
              value: "Authorization, Content-Type",
            },
          ],
        }),
      ],
      [
        "an authorizationUrl field and the word Bearer in prose",
        entryWith({
          responseBody: JSON.stringify({
            authorizationUrl: "https://example.test/oauth",
            note: "Bearer of good news",
          }),
        }),
      ],
      [
        "an Authorization header whose value is only the word Bearer",
        entryWith({
          requestHeaders: [{ name: "Authorization", value: "Bearer" }],
        }),
      ],
      [
        "a value-first Authorization header whose value is only the word Bearer",
        entryWith({
          requestHeaders: [{ value: "Bearer", name: "Authorization" }],
        }),
      ],
      [
        "an Authorization value that is only the word Bearer",
        entryWith({
          responseBody: JSON.stringify({ Authorization: "Bearer" }),
        }),
      ],
      [
        "an Authorization value with a Bearer scheme and no token",
        entryWith({
          responseBody: JSON.stringify({ Authorization: "Bearer " }),
        }),
      ],
    ];

    describe.each(harFormats)("%s", (_format, indent) => {
      it.each(acceptedHars)("accepts a HAR with %s", (_label, entry) => {
        const harPath = writeHar(tmpDir, "clean.har", [entry], indent);
        expect(() => {
          assertNoSensitiveData(harPath, "", "");
        }).not.toThrow();
        expect(fs.existsSync(harPath)).toBe(true);
      });
    });
  });

  it("refuses and deletes a HAR that still names the live user", () => {
    const harPath = writeHar(tmpDir, "user.har", [
      {
        request: {
          method: "GET",
          url: "https://p3.theseed.test/services/Workspace/live.user@patricbrc.org/home",
        },
        response: { status: 200 },
      },
    ]);

    expect(() => {
      assertNoSensitiveData(harPath, "live.user@patricbrc.org", "");
    }).toThrow('live username "live.user@patricbrc.org" appears in HAR');
    expect(fs.existsSync(harPath)).toBe(false);
  });
});
