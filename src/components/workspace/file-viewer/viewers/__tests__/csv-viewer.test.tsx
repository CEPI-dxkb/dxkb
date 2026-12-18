import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import type { ReactElement } from "react";

import { server } from "@/test-helpers/msw-server";
import { createQueryClientWrapper } from "@/test-helpers/react";
import { trimTruncatedCsvToCompleteRecords } from "../csv-preview-utils";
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

function renderCsv(ui: ReactElement) {
  return render(ui, { wrapper: createQueryClientWrapper() });
}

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

    renderCsv(<CsvViewer filePath="/workspace/samples.csv" fileName="samples.csv" objectId="object-a" />);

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

    renderCsv(
      <CsvViewer
        filePath="/workspace/large.csv"
        fileName="large.csv"
        objectId="object-a"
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

  it("drops an incomplete trailing multiline quoted record when the preview is truncated", async () => {
    server.use(
      http.get("/api/workspace/preview/*", () =>
        new HttpResponse('name,value\nok,1\nq,"x\ny\n', {
          headers: {
            "Content-Type": "text/csv",
            "X-Truncated": "true",
          },
        }),
      ),
    );

    renderCsv(
      <CsvViewer
        filePath="/workspace/multiline.csv"
        fileName="multiline.csv"
        objectId="object-a"
        fileSize={8 * 1024 * 1024}
      />,
    );

    await waitFor(() => {
      expect(renderedNames()).toEqual(["ok"]);
    });

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(/Preview truncated/);
  });

  it("shows the truncation notice and Download full file when only the header fits in the truncated preview", async () => {
    server.use(
      http.get("/api/workspace/preview/*", () =>
        new HttpResponse('name,value\nq,"unclosed huge first row\n', {
          headers: {
            "Content-Type": "text/csv",
            "X-Truncated": "true",
          },
        }),
      ),
    );

    renderCsv(
      <CsvViewer
        filePath="/workspace/huge-row.csv"
        fileName="huge-row.csv"
        objectId="object-a"
        fileSize={8 * 1024 * 1024}
      />,
    );

    expect(
      await screen.findByText(
        /No complete rows fit within the 5(\.0)? MB preview limit/,
      ),
    ).toBeInTheDocument();
    const notice = screen.getByRole("status");
    expect(notice).toHaveTextContent(/Preview truncated to 5(\.0)? MB of 8(\.0)? MB/);
    expect(
      within(notice).getByRole("button", { name: "Download full file" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("splits a .tsv file's columns on tabs", async () => {
    server.use(
      http.get("/api/workspace/preview/*", () =>
        HttpResponse.text("name\tvalue\nsample_1\t1,5\nsample_2\t2\n"),
      ),
    );

    renderCsv(<CsvViewer filePath="/workspace/samples.tsv" fileName="samples.tsv" objectId="object-a" />);

    await waitFor(() => {
      expect(renderedNames()).toEqual(["sample_1", "sample_2"]);
    });
    expect(screen.getByRole("button", { name: "Sort by value" })).toBeInTheDocument();
    // A comma inside a TSV cell is data, not a column break.
    expect(screen.getByRole("cell", { name: "1,5" })).toBeInTheDocument();
  });

  it("opens a file over the preview limit in the text viewer instead of parsing it", async () => {
    const previewRequests: string[] = [];
    const viewRequests: string[] = [];
    server.use(
      http.get("/api/workspace/preview/*", ({ request }) => {
        previewRequests.push(new URL(request.url).pathname);
        return HttpResponse.text("name,value\nsample_1,1\n");
      }),
      http.get("/api/workspace/view/*", ({ request }) => {
        viewRequests.push(new URL(request.url).pathname);
        return HttpResponse.text("name,value\nsample_1,1\n");
      }),
    );

    renderCsv(
      <CsvViewer
        filePath="/workspace/huge.csv"
        fileName="huge.csv"
        objectId="object-a"
        fileSize={10 * 1024 * 1024 + 1}
      />,
    );

    await waitFor(() => {
      expect(viewRequests).toEqual(["/api/workspace/view/workspace/huge.csv"]);
    });
    expect(previewRequests).toEqual([]);
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });
});

describe("trimTruncatedCsvToCompleteRecords", () => {
  it("preserves a normal truncated CSV ending with an outside-quote newline", () => {
    expect(trimTruncatedCsvToCompleteRecords("name,value\nok,1\nb,2\n")).toBe(
      "name,value\nok,1\nb,2\n",
    );
  });

  it("preserves CRLF records and drops an incomplete trailing unquoted record", () => {
    expect(
      trimTruncatedCsvToCompleteRecords("name,value\r\nok,1\r\npartial,row"),
    ).toBe("name,value\r\nok,1\r\n");
  });

  it("cuts back to the last outside-quote newline when truncated mid-multiline quoted field", () => {
    expect(
      trimTruncatedCsvToCompleteRecords('name,value\nok,1\nq,"x\ny\n'),
    ).toBe("name,value\nok,1\n");
  });

  it("tracks escaped double quotes and empty quoted fields accurately", () => {
    const complete = 'name,value\n"a""b","line1\nline2"\n"","""""""\nstill inside\n';
    expect(trimTruncatedCsvToCompleteRecords(complete)).toBe(
      'name,value\n"a""b","line1\nline2"\n',
    );

    const closedEscaped = 'name,value\n"","""x""\ny"\n';
    expect(trimTruncatedCsvToCompleteRecords(closedEscaped)).toBe(closedEscaped);
  });

  it("returns empty string when no outside-quote newline exists", () => {
    expect(trimTruncatedCsvToCompleteRecords('header,"unclosed\nline')).toBe("");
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

    renderCsv(<CsvViewer filePath="/workspace/samples.csv" fileName="samples.csv" objectId="object-a" />);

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

    renderCsv(<CsvViewer filePath="/workspace/samples.csv" fileName="samples.csv" objectId="object-a" />);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("HTTP error! status: 503");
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

    renderCsv(<CsvViewer filePath="/workspace/samples.csv" fileName="samples.csv" objectId="object-a" />);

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

    renderCsv(<CsvViewer filePath="/workspace/samples.csv" fileName="samples.csv" objectId="object-a" />);

    await user.click(await screen.findByRole("button", { name: "Retry" }));

    await waitFor(() => {
      expect(renderedNames()).toEqual(["sample_1"]);
    });
    expect(requests).toBe(2);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("keeps the message and shows Retrying… while the retry is in flight", async () => {
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    let requests = 0;
    server.use(
      http.get("/api/workspace/preview/*", async () => {
        requests += 1;
        if (requests === 1) {
          return HttpResponse.json({ error: timedOut, code: "upstream" }, { status: 504 });
        }
        await held;
        return HttpResponse.text("name,value\nsample_1,1\n");
      }),
    );
    const user = userEvent.setup();

    renderCsv(<CsvViewer filePath="/workspace/samples.csv" fileName="samples.csv" objectId="object-a" />);

    await user.click(await screen.findByRole("button", { name: "Retry" }));

    expect(await screen.findByRole("button", { name: "Retrying…" })).toBeDisabled();
    expect(screen.getByRole("alert")).toHaveTextContent(timedOut);

    release();
    await waitFor(() => {
      expect(renderedNames()).toEqual(["sample_1"]);
    });
  });
});

describe("CsvViewer caching", () => {
  it("serves a file opened again from the query cache", async () => {
    let requests = 0;
    server.use(
      http.get("/api/workspace/preview/*", () => {
        requests += 1;
        return HttpResponse.text("name,value\nsample_1,1\n");
      }),
    );
    const wrapper = createQueryClientWrapper();

    const first = render(
      <CsvViewer filePath="/workspace/samples.csv" fileName="samples.csv" objectId="object-a" />,
      { wrapper },
    );
    await waitFor(() => {
      expect(renderedNames()).toEqual(["sample_1"]);
    });
    first.unmount();

    render(<CsvViewer filePath="/workspace/samples.csv" fileName="samples.csv" objectId="object-a" />, {
      wrapper,
    });

    expect(renderedNames()).toEqual(["sample_1"]);
    expect(requests).toBe(1);
  });

  it("reads again when the path holds a new object", async () => {
    let requests = 0;
    server.use(
      http.get("/api/workspace/preview/*", () => {
        requests += 1;
        return HttpResponse.text(
          requests === 1
            ? "name,value\nsample_old,1\n"
            : "name,value\nsample_new,2\n",
        );
      }),
    );
    const wrapper = createQueryClientWrapper();

    const first = render(
      <CsvViewer filePath="/workspace/samples.csv" fileName="samples.csv" objectId="object-a" />,
      { wrapper },
    );
    await waitFor(() => {
      expect(renderedNames()).toEqual(["sample_old"]);
    });
    first.unmount();

    render(
      <CsvViewer filePath="/workspace/samples.csv" fileName="samples.csv" objectId="object-b" />,
      { wrapper },
    );

    await waitFor(() => {
      expect(renderedNames()).toEqual(["sample_new"]);
    });
    expect(requests).toBe(2);
  });
});
