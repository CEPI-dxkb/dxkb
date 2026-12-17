import { act } from "@testing-library/react";

/**
 * jsdom has no `window.matchMedia`, so this stubs it to answer every query with `matches`
 * (default false) and returns the stub. Call it in `beforeEach`; restore with `vi.unstubAllGlobals()`.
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

/**
 * Like `stubMatchMedia`, but the answer can change: `setMatches(next)` flips every query and calls the
 * `change` listeners inside `act`, as crossing a breakpoint does.
 */
export function stubMatchMediaSwitch(initial = false) {
  const listeners = new Set<() => void>();
  const state = { matches: initial };
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      get matches() {
        return state.matches;
      },
      media: query,
      onchange: null,
      addEventListener: (_event: string, listener: () => void) => {
        listeners.add(listener);
      },
      removeEventListener: (_event: string, listener: () => void) => {
        listeners.delete(listener);
      },
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(() => false),
    })),
  );
  return {
    setMatches(next: boolean) {
      act(() => {
        state.matches = next;
        for (const listener of [...listeners]) listener();
      });
    },
  };
}
