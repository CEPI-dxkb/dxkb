import { render, screen } from "@testing-library/react";
import ReportViewerPage, { generateMetadata } from "../page";

/** The page is an async server component: resolve it, then render what it returns. */
async function renderPage(path?: string[], back?: string) {
  render(
    await ReportViewerPage({
      params: Promise.resolve({ path }),
      searchParams: Promise.resolve({ back }),
    }),
  );
}

describe("/viewer/report/[[...path]]", () => {
  it.each([
    ["a bare /viewer/report", undefined],
    ["an empty segment array", []],
  ])("renders the empty state and no report for %s", async (_name, path) => {
    await renderPage(path);

    expect(screen.getByText("No file path provided.")).toBeInTheDocument();
    expect(document.querySelector("iframe")).toBeNull();
  });

  it("frames the report from the sandboxed view route with a link back to the job", async () => {
    // Catch-all segments arrive percent-encoded, one per path segment.
    await renderPage([
      "user%40bvbrc",
      "home",
      "Assemblies",
      ".my%20assembly",
      "my%20assembly_assembly_report.html",
    ]);

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "my assembly_assembly_report.html",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Back to job: my assembly" }),
    ).toHaveAttribute(
      "href",
      "/workspace/user@bvbrc/home/Assemblies/my%20assembly",
    );

    const frame = screen.getByTitle("my assembly_assembly_report.html");
    // The iframe still loads the bare route, so its sandbox CSP and nosniff
    // headers apply, and keeps the preview panel's `sandbox` attribute.
    expect(frame).toHaveAttribute(
      "src",
      "/api/workspace/view/user@bvbrc/home/Assemblies/.my%20assembly/my%20assembly_assembly_report.html",
    );
    expect(frame).toHaveAttribute("sandbox", "allow-scripts");
  });

  it("goes back to the public workspace view it was opened from", async () => {
    await renderPage(
      ["owner%40bvbrc", "Data", ".job", "report.html"],
      "/workspace/public/owner@bvbrc/Data/job",
    );

    expect(
      screen.getByRole("link", { name: "Back to job: job" }),
    ).toHaveAttribute("href", "/workspace/public/owner@bvbrc/Data/job");
  });

  it("ignores a back parameter that is not an in-app workspace path", async () => {
    await renderPage(
      ["user%40bvbrc", "home", ".job", "report.html"],
      "https://evil.example/",
    );

    expect(
      screen.getByRole("link", { name: "Back to job: job" }),
    ).toHaveAttribute("href", "/workspace/user@bvbrc/home/job");
  });

  it("links a file outside a job back to its folder", async () => {
    await renderPage(["user%40bvbrc", "home", "Docs", "notes.html"]);

    expect(
      screen.getByRole("link", { name: "Back to folder: Docs" }),
    ).toHaveAttribute("href", "/workspace/user@bvbrc/home/Docs");
  });

  it("titles the tab with the report's file name", async () => {
    await expect(
      generateMetadata({
        params: Promise.resolve({
          // generateMetadata gets decoded segments (route-params.ts).
          path: ["user@bvbrc", "home", ".job", "Job_assembly_report.html"],
        }),
      }),
    ).resolves.toEqual({ title: "Job_assembly_report.html | Report" });
    await expect(
      generateMetadata({ params: Promise.resolve({ path: undefined }) }),
    ).resolves.toEqual({ title: "Report" });
  });
});
