import React from "react";
import "@testing-library/jest-dom/vitest";

// vitest skips localStorage/sessionStorage because Node 25+ defines them, so
// re-bind jsdom's in beforeEach (a suite's `vi.unstubAllGlobals()` restores
// Node's undefined getter).
beforeEach(() => {
  const dom = (global as unknown as { jsdom?: { window: Window & typeof globalThis } }).jsdom;
  if (dom) {
    vi.stubGlobal("localStorage", dom.window.localStorage);
    vi.stubGlobal("sessionStorage", dom.window.sessionStorage);
  }
});


// jsdom has no layout and no `scrollIntoView`; components call it unguarded, so give every test a no-op. A test that
// asserts a scroll replaces it with a spy (`vi.spyOn(Element.prototype, "scrollIntoView")`). The `typeof` check is for
// the suites that run in the node environment, which have no `Element`.
if (
  typeof Element !== "undefined" &&
  typeof Element.prototype.scrollIntoView !== "function"
) {
  Object.defineProperty(Element.prototype, "scrollIntoView", {
    configurable: true,
    writable: true,
    value: () => undefined,
  });
}

// jsdom's `Range` has no `getClientRects` or `getBoundingClientRect`; CodeMirror measures its text with them on the
// animation frame after it draws (`CodeMirrorText`, `CodeMirrorViewer`), and would throw an uncaught error. Give
// them the empty rects of a page with no layout.
if (typeof Range !== "undefined") {
  if (typeof Range.prototype.getClientRects !== "function") {
    Object.defineProperty(Range.prototype, "getClientRects", {
      configurable: true,
      writable: true,
      value: () => document.createElement("div").getClientRects(),
    });
  }
  if (typeof Range.prototype.getBoundingClientRect !== "function") {
    Object.defineProperty(Range.prototype, "getBoundingClientRect", {
      configurable: true,
      writable: true,
      value: () => document.createElement("div").getBoundingClientRect(),
    });
  }
}

const { clearTestCookies, testCookieStore } = await import(
  "@/test-helpers/api-route-helpers"
);

vi.mock("next/headers", () => ({
  cookies: vi.fn(() => Promise.resolve(testCookieStore)),
}));

// `server-only` throws outside Next's bundler; this global mock covers every
// test file, so none needs its own.
vi.mock("server-only", () => ({}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    back: vi.fn(),
    prefetch: vi.fn(),
  }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT: ${url}`);
  },
}));

vi.mock("next/image", () => ({
  default: ({ src, alt, ...rest }: Record<string, unknown>) =>
    React.createElement("img", { src, alt, ...rest }),
}));

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

import { server } from "@/test-helpers/msw-server";
// The profile and shared upstream caches outlive a request by design, so clear
// them between tests.
import { clearProfileCache } from "@/lib/auth/server/profile-cache";
import { clearAllSharedCaches } from "@/lib/shared-cache";
beforeAll(() => { server.listen({ onUnhandledRequest: "error" }); });
afterEach(() => {
  server.resetHandlers();
  clearTestCookies();
  clearProfileCache();
  clearAllSharedCaches();
});
afterAll(() => { server.close(); });
