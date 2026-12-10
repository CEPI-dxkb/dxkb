import { act, renderHook } from "@testing-library/react"

import { useGridDensity } from "../use-grid-density"

describe("useGridDensity", () => {
  it("defaults to compact and updates", () => {
    const { result } = renderHook(() => useGridDensity())
    expect(result.current[0]).toBe("compact")
    act(() => {
      result.current[1]("comfortable")
    })
    expect(result.current[0]).toBe("comfortable")
  })
})
