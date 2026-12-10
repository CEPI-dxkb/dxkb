import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";

import { server } from "@/test-helpers/msw-server";
import { CsvViewer } from "../csv-viewer";

vi.mock("@tanstack/react-virtual", () => ({
  useVirtualizer: ({ count, estimateSize }: { count: number; estimateSize: () => number }) => ({
    getVirtualItems: () =>
      Array.from({ length: count }, (_, index) => ({
        index,
        start: index * estimateSize(),
        end: (index + 1) * estimateSize(),
        size: estimateSize(),
        key: index,
        lane: 0,
      })),
    getTotalSize: () => count * estimateSize(),
    measureElement: vi.fn(),
  }),
}));

function renderedNames(): string[] {
  return screen
    .getAllByRole("row")
    .slice(1)
    .filter((row) => row.hasAttribute("data-index"))
    .map((row) => within(row).getAllByRole("cell")[0]?.textContent ?? "");
}

describe("CsvViewer", () => {
  it("fetches via the bounded preview route and refreshes virtual rows for ascending and descending client sorting", async () => {
    const requested: string[] = [];
    server.use(
      http.get("/api/workspace/preview/*", ({ request }) => {
        const url = new URL(request.url);
        requested.push(`${url.pathname}${url.search}`);
        return HttpResponse.text("name,value\nsample_12,2\nsample_2,1\nsample_1,3\n");
      }),
    );
    const user = userEvent.setup();

    render(<CsvViewer filePath="/workspace/samples.csv" fileName="samples.csv" />);

    await waitFor(() => {
      expect(renderedNames()).toEqual(["sample_12", "sample_2", "sample_1"]);
    });

    expect(requested).toEqual([
      `/api/workspace/preview/workspace/samples.csv?maxBytes=${String(5 * 1024 * 1024)}`,
    ]);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Sort by name" }));
    expect(renderedNames()).toEqual(["sample_1", "sample_2", "sample_12"]);

    await user.click(screen.getByRole("button", { name: "Sort by name" }));
    expect(renderedNames()).toEqual(["sample_12", "sample_2", "sample_1"]);
  });

  it("shows a truncation notice with Download full file when the preview response sets X-Truncated", async () => {
    server.use(
      http.get("/api/workspace/preview/*", () =>
        new HttpResponse("name,value\nsample_1,1\n", {
          headers: {
            "Content-Type": "text/csv",
            "X-Truncated": "true",
          },
        }),
      ),
    );

    render(
      <CsvViewer
        filePath="/workspace/large.csv"
        fileName="large.csv"
        fileSize={8 * 1024 * 1024}
      />,
    );

    await waitFor(() => {
      expect(renderedNames()).toEqual(["sample_1"]);
    });

    const notice = screen.getByRole("status");
    expect(notice).toHaveTextContent(/Preview truncated to 5(\.0)? MB of 8(\.0)? MB/);
    expect(
      within(notice).getByRole("button", { name: "Download full file" }),
    ).toBeInTheDocument();
  });
});

describe("CsvViewer when the preview route fails", () => {
  const timedOut =
    "The BV-BRC file storage service did not respond (timed out after 30 s).";

  it("shows the route's own message for a 504, with Retry", async () => {
    server.use(
      http.get("/api/workspace/preview/*", () =>
        HttpResponse.json({ error: timedOut, code: "upstream" }, { status: 504 }),
      ),
    );

    render(<CsvViewer filePath="/workspace/samples.csv" fileName="samples.csv" />);

    expect(await screen.findByRole("alert")).toHaveTextContent(timedOut);
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });

  it("falls back to the status line, with no markup, for a non-JSON body", async () => {
    server.use(
      http.get(
        "/api/workspace/preview/*",
        () =>
          new HttpResponse("<html>Maintenance</html>", {
            status: 503,
            statusText: "Service Unavailable",
            headers: { "Content-Type": "text/html" },
          }),
      ),
    );

    render(<CsvViewer filePath="/workspace/samples.csv" fileName="samples.csv" />);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("HTTP 503 Service Unavailable");
    expect(alert).not.toHaveTextContent("<html>");
  });

  it("condenses a very long parse error, with Retry", async () => {
    // A stray quote makes csv-parse name the offending column, so a long header
    // makes its message long. Relies on csv-parse echoing the column name in its
    // error message, which is why the header is 500 chars.
    server.use(
      http.get("/api/workspace/preview/*", () =>
        HttpResponse.text(`${"h".repeat(500)},value\nab"c,1\n`),
      ),
    );

    render(<CsvViewer filePath="/workspace/samples.csv" fileName="samples.csv" />);

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("…");
    expect(alert.textContent).not.toContain("h".repeat(301));
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });

  it("Retry refetches and renders the rows", async () => {
    let requests = 0;
    server.use(
      http.get("/api/workspace/preview/*", () => {
        requests += 1;
        return requests === 1
          ? HttpResponse.json({ error: timedOut, code: "upstream" }, { status: 504 })
          : HttpResponse.text("name,value\nsample_1,1\n");
      }),
    );
    const user = userEvent.setup();

    render(<CsvViewer filePath="/workspace/samples.csv" fileName="samples.csv" />);

    await user.click(await screen.findByRole("button", { name: "Retry" }));

    await waitFor(() => {
      expect(renderedNames()).toEqual(["sample_1"]);
    });
    expect(requests).toBe(2);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
