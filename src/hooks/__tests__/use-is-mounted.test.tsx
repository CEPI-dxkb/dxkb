import { renderHook } from "@testing-library/react";
import { renderToString } from "react-dom/server";

import { useIsMounted } from "@/hooks/use-is-mounted";

function Probe() {
  return <span>{String(useIsMounted())}</span>;
}

describe("useIsMounted", () => {
  it("returns true in a client (jsdom) environment", () => {
    const { result } = renderHook(() => useIsMounted());

    expect(result.current).toBe(true);
  });

  it("renders false on the server so hydration starts from the same markup", () => {
    expect(renderToString(<Probe />)).toBe("<span>false</span>");
  });
});
