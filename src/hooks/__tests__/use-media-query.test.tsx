import { act, renderHook } from "@testing-library/react";
import { renderToString } from "react-dom/server";

import { useMediaQuery, useMediaQueryState } from "@/hooks/use-media-query";

const query = "(min-width: 80rem)";

/**
 * A media query list that really dispatches `change` (the shared
 * `stubMatchMedia` helper no-ops its listeners), with spies on the two calls
 * the hook makes.
 */
function stubQueryList(matches: boolean) {
  const list = Object.assign(new EventTarget(), { matches, media: query });
  const addEventListener = vi.spyOn(list, "addEventListener");
  const removeEventListener = vi.spyOn(list, "removeEventListener");
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => list),
  );
  return { list, addEventListener, removeEventListener };
}

describe("useMediaQueryState", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each([true, false])("starts at what the query matches (%s)", (matches) => {
    stubQueryList(matches);
    const { result } = renderHook(() => useMediaQueryState(query));

    expect(result.current).toBe(matches);
  });

  it("follows the query when it changes", () => {
    const { list } = stubQueryList(false);
    const { result } = renderHook(() => useMediaQueryState(query));
    expect(result.current).toBe(false);

    act(() => {
      list.matches = true;
      list.dispatchEvent(new Event("change"));
    });

    expect(result.current).toBe(true);
  });

  it("stops listening on unmount, with the listener it added", () => {
    const { addEventListener, removeEventListener } = stubQueryList(false);
    const { unmount } = renderHook(() => useMediaQueryState(query));

    expect(addEventListener).toHaveBeenCalledTimes(1);
    expect(addEventListener).toHaveBeenCalledWith("change", expect.any(Function));
    expect(removeEventListener).not.toHaveBeenCalled();

    unmount();

    expect(removeEventListener).toHaveBeenCalledTimes(1);
    expect(removeEventListener).toHaveBeenCalledWith(
      "change",
      addEventListener.mock.calls[0]?.[1],
    );
  });

  it("is unknown on the server, where the window is not", () => {
    stubQueryList(true);
    function Probe() {
      return <span>{String(useMediaQueryState(query))}</span>;
    }

    expect(renderToString(<Probe />)).toContain(">undefined<");
  });
});

describe("useMediaQuery", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("answers the caller's fallback on the server", () => {
    stubQueryList(false);
    function Probe({ serverMatches }: { serverMatches?: boolean }) {
      return <span>{String(useMediaQuery(query, serverMatches))}</span>;
    }

    expect(renderToString(<Probe serverMatches />)).toContain(">true<");
    expect(renderToString(<Probe />)).toContain(">false<");
  });

  it("answers the real query in the browser, whatever the fallback", () => {
    stubQueryList(false);
    const { result } = renderHook(() => useMediaQuery(query, true));

    expect(result.current).toBe(false);
  });
});
