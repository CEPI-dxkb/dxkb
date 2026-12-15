import { fileTableRowHeightPx, filesRowHeightPx } from "@/lib/grid/density";

describe("fileTableRowHeightPx", () => {
  it("the files look is 36 px whatever the density", () => {
    expect(filesRowHeightPx).toBe(36);
    expect(fileTableRowHeightPx("files", "compact")).toBe(36);
    expect(fileTableRowHeightPx("files", "comfortable")).toBe(36);
    expect(fileTableRowHeightPx("grid", "compact")).toBe(26);
    expect(fileTableRowHeightPx("grid", "comfortable")).toBe(32);
  });
});
