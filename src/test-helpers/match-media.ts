/**
 * jsdom has no `window.matchMedia`. Stubs it so every query answers `matches`
 * (default false), and returns the stub so a test can assert on it. Call it in
 * `beforeEach`; restore with `vi.unstubAllGlobals()`.
 */
export function stubMatchMedia(matches = false) {
  const stub = vi.fn((query: string) => ({
    matches,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(() => false),
  }));
  vi.stubGlobal("matchMedia", stub);
  return stub;
}
