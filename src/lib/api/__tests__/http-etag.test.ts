import { describe, expect, it } from "vitest";
import {
  computeWeakEtag,
  matchesIfNoneMatch,
  maybeNotModified,
} from "../http-etag";

describe("computeWeakEtag", () => {
  it("produces a deterministic weak 16-hex SHA-256 entity-tag for strings and binary buffers", () => {
    const text = "ATOM      1  N   MET A   1";
    const bytes = new TextEncoder().encode(text);
    const buffer = bytes.buffer.slice(
      bytes.byteOffset,
      bytes.byteOffset + bytes.byteLength,
    );

    const fromString = computeWeakEtag(text);
    const fromUint8 = computeWeakEtag(bytes);
    const fromBuffer = computeWeakEtag(buffer);

    expect(fromString).toMatch(/^W\/"[0-9a-f]{16}"$/);
    expect(fromUint8).toBe(fromString);
    expect(fromBuffer).toBe(fromString);
    expect(computeWeakEtag(`${text}\n`)).not.toBe(fromString);
  });
});

describe("matchesIfNoneMatch", () => {
  const etag = 'W/"0123456789abcdef"';

  it("matches exact weak tags, strong tags (RFC 9110 weak comparison), wildcard, and comma-separated lists", () => {
    expect(matchesIfNoneMatch('W/"0123456789abcdef"', etag)).toBe(true);
    expect(matchesIfNoneMatch('"0123456789abcdef"', etag)).toBe(true);
    expect(matchesIfNoneMatch("*", etag)).toBe(true);
    expect(
      matchesIfNoneMatch('W/"other", "0123456789abcdef", W/"third"', etag),
    ).toBe(true);
    expect(
      matchesIfNoneMatch('W/"a,b", W/"0123456789abcdef"', etag),
    ).toBe(true);
  });

  it("returns false for missing, non-matching, or malformed headers", () => {
    expect(matchesIfNoneMatch(null, etag)).toBe(false);
    expect(matchesIfNoneMatch(undefined, etag)).toBe(false);
    expect(matchesIfNoneMatch("", etag)).toBe(false);
    expect(matchesIfNoneMatch('W/"fedcba9876543210"', etag)).toBe(false);
    expect(matchesIfNoneMatch('w/"0123456789abcdef"', etag)).toBe(false);
    expect(matchesIfNoneMatch("0123456789abcdef", etag)).toBe(false);
  });
});

describe("maybeNotModified", () => {
  it("sets ETag and returns null when If-None-Match does not match", () => {
    const etag = computeWeakEtag("payload");
    const headers = new Headers({
      "Cache-Control": "public, max-age=300",
      "Content-Type": "application/json",
    });
    const request = new Request("http://localhost/test");

    const response = maybeNotModified(request, headers, etag);

    expect(response).toBeNull();
    expect(headers.get("ETag")).toBe(etag);
  });

  it("returns 304 with empty body and preserves ETag, Cache-Control, and Vary on match", async () => {
    const etag = computeWeakEtag("payload");
    const headers = new Headers({
      "Cache-Control": "public, max-age=300",
      "Content-Type": "application/json",
      Vary: "Accept-Encoding",
    });
    const request = new Request("http://localhost/test", {
      headers: { "If-None-Match": etag },
    });

    const response = maybeNotModified(request, headers, etag);

    expect(response).not.toBeNull();
    expect(response?.status).toBe(304);
    expect(response?.body).toBeNull();
    await expect(response?.text()).resolves.toBe("");
    expect(response?.headers.get("ETag")).toBe(etag);
    expect(response?.headers.get("Cache-Control")).toBe("public, max-age=300");
    expect(response?.headers.get("Vary")).toBe("Accept-Encoding");
    expect(response?.headers.get("Content-Type")).toBeNull();
  });
});
