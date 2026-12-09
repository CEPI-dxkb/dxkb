import { resultLocationPreview } from "../use-protein-structure-prediction-page";

describe("resultLocationPreview", () => {
  it("joins the folder and name with one slash", () => {
    expect(resultLocationPreview("/u@bvbrc/home/Jobs/", "/fold-1")).toBe(
      "/u@bvbrc/home/Jobs/fold-1",
    );
  });

  it("asks for the Output Name when only the folder is set", () => {
    expect(resultLocationPreview("/u@bvbrc/home", "  ")).toBe(
      "/u@bvbrc/home/(enter Output Name)",
    );
  });

  it("asks for both when the folder is not set", () => {
    expect(resultLocationPreview(" ", "fold-1")).toBe(
      "(set Output Folder and Output Name)",
    );
  });
});
