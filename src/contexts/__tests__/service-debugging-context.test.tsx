import { renderHook } from "@testing-library/react";
import { useServiceDebugging } from "../service-debugging-context";

describe("ServiceDebuggingContext", () => {
  it("useServiceDebugging throws outside provider", () => {
    expect(() => renderHook(() => useServiceDebugging())).toThrow(
      "useServiceDebugging must be used within a ServiceDebuggingProvider",
    );
  });
});
