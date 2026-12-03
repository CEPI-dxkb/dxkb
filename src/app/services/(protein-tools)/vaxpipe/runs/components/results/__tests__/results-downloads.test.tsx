import { render, screen, within } from "@testing-library/react";

import { buildFolderHref } from "@/components/navbars/workspace-nav-utils";
import { getProxyUrl } from "@/components/workspace/file-viewer/file-viewer-registry";
import { fixtureName } from "@/lib/vaxpipe/results/__tests__/fixtures";

import { ResultsDownloads } from "../results-downloads";
import { branchFiles, manifestOf, outputFolder } from "./results-test-data";

describe("ResultsDownloads", () => {
  it("links the output folder to its workspace page", () => {
    render(<ResultsDownloads manifest={manifestOf()} />);

    expect(screen.getByRole("link", { name: "Output folder" })).toHaveAttribute(
      "href",
      buildFolderHref(outputFolder),
    );
  });

  it("says so when GoWe reported no output folder", () => {
    render(<ResultsDownloads manifest={manifestOf(["esm"], { folderPath: null })} />);

    expect(screen.queryByRole("link", { name: "Output folder" })).toBeNull();
    expect(screen.getByText("No output folder was reported.")).toBeInTheDocument();
  });

  it("offers each branch's three files as downloads of the file's own name", () => {
    render(<ResultsDownloads manifest={manifestOf(["esm", "pmpnn"])} />);

    const expected = [
      ["ESM frequency", "esm", "frequency"],
      ["ESM energy summary", "esm", "summary"],
      ["ESM energy samples", "esm", "samples"],
      ["ProteinMPNN frequency", "pmpnn", "frequency"],
      ["ProteinMPNN energy summary", "pmpnn", "summary"],
      ["ProteinMPNN energy samples", "pmpnn", "samples"],
    ] as const;
    for (const [name, branch, kind] of expected) {
      const basename = fixtureName(branch, kind);
      const link = screen.getByRole("link", { name });
      expect(link).toHaveAttribute(
        "href",
        getProxyUrl(`${outputFolder}/${basename}`),
      );
      expect(link.getAttribute("href")).toMatch(/^\/api\/workspace\/view\//);
      expect(link).toHaveAttribute("download", basename);
    }
  });

  it("groups the files under the branch's label with the file type", () => {
    render(<ResultsDownloads manifest={manifestOf(["esm", "pmpnn"])} />);

    const items = screen.getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent(
      "ESM — frequency / energy summary / energy samples (.csv)",
    );
    expect(items[1]).toHaveTextContent(
      "ProteinMPNN — frequency / energy summary / energy samples (.csv)",
    );
  });

  it("lists only the files a branch delivered, and no row for a branch with none", () => {
    const manifest = manifestOf(["esm", "pmpnn", "indes"]);
    manifest.branches[0] = { ...branchFiles("esm"), energySamples: null };
    manifest.branches[1] = {
      branch: "pmpnn",
      frequency: null,
      energySummary: null,
      energySamples: null,
    };
    render(<ResultsDownloads manifest={manifest} />);

    const items = screen.getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(within(items[0]).getAllByRole("link")).toHaveLength(2);
    expect(
      screen.queryByRole("link", { name: "ESM energy samples" }),
    ).toBeNull();
    expect(screen.queryByText(/ProteinMPNN —/)).toBeNull();
    expect(items[1]).toHaveTextContent("Interface design —");
  });
});
