import { resolveViewer, iframeNeedsScripts } from "../file-viewer-registry";

describe("FileViewerContent routing logic", () => {
  it("routes .tsv files to csv viewer", () => {
    expect(resolveViewer("tsv", "data.tsv")).toBe("csv");
  });

  it("routes .html files to iframe viewer", () => {
    expect(resolveViewer("html", "report.html")).toBe("iframe");
  });

  it("routes .htm files to iframe viewer", () => {
    expect(resolveViewer("html", "report.htm")).toBe("iframe");
  });

  describe("iframeNeedsScripts", () => {
    it("returns true for PDF files", () => {
      expect(iframeNeedsScripts("document.pdf")).toBe(true);
    });

    it("returns true for HTML files", () => {
      expect(iframeNeedsScripts("page.html")).toBe(true);
    });

    it("returns true for HTM files", () => {
      expect(iframeNeedsScripts("page.htm")).toBe(true);
    });

    it("returns false for PDB files", () => {
      expect(iframeNeedsScripts("model.pdb")).toBe(false);
    });
  });
});
