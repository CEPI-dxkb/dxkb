import { render, screen, within } from "@testing-library/react";

import { formatDate } from "@/lib/services/workspace/helpers";

import { RunsTable } from "../runs-table";
import { listItem } from "./runs-test-data";

// Counts the calls to `formatDate`, which a row makes once each time it renders.
vi.mock("@/lib/services/workspace/helpers", async (importOriginal) => {
  const original =
    await importOriginal<typeof import("@/lib/services/workspace/helpers")>();
  return { ...original, formatDate: vi.fn(original.formatDate) };
});

const tenAmFiveMinutesIn = Date.parse("2026-12-02T10:05:00Z");

function rowFor(sample: string) {
  return screen.getByRole("row", { name: new RegExp(sample) });
}

describe("RunsTable", () => {
  it("has the five columns the list reads by", () => {
    render(<RunsTable runs={[listItem()]} now={tenAmFiveMinutesIn} />);

    const headers = screen
      .getAllByRole("columnheader")
      .map((header) => header.textContent);
    expect(headers).toEqual(["State", "Sample", "Created", "Duration", "Run id"]);
  });

  it("links each sample to its run page, with the id escaped as a path segment", () => {
    render(
      <RunsTable
        runs={[
          listItem({ id: "sub_a", sample: "sample-a" }),
          listItem({ id: "sub/b c", sample: "sample-b" }),
        ]}
        now={tenAmFiveMinutesIn}
      />,
    );

    expect(screen.getByRole("link", { name: "sample-a (sub_a)" })).toHaveAttribute(
      "href",
      "/services/vaxpipe/runs/sub_a",
    );
    expect(screen.getByRole("link", { name: "sample-b (sub/b c)" })).toHaveAttribute(
      "href",
      "/services/vaxpipe/runs/sub%2Fb%20c",
    );
  });

  it("tells links to runs of the same sample apart by the run id in each link's name", () => {
    render(
      <RunsTable
        runs={[
          listItem({ id: "sub_9f1c2b7e-aaaa-4bbb", sample: "3ft7" }),
          listItem({ id: "sub_0d4e8a61-cccc-4ddd", sample: "3ft7" }),
        ]}
        now={tenAmFiveMinutesIn}
      />,
    );

    const links = screen.getAllByRole("link");
    expect(links.map((link) => link.textContent)).toEqual(["3ft7", "3ft7"]);
    expect(
      screen.getByRole("link", { name: "3ft7 (sub_9f1c2b7e)" }),
    ).toHaveAttribute("href", "/services/vaxpipe/runs/sub_9f1c2b7e-aaaa-4bbb");
    expect(
      screen.getByRole("link", { name: "3ft7 (sub_0d4e8a61)" }),
    ).toHaveAttribute("href", "/services/vaxpipe/runs/sub_0d4e8a61-cccc-4ddd");
  });

  it("keeps the order it was given, which is newest first from the route", () => {
    render(
      <RunsTable
        runs={[
          listItem({ id: "sub_new", sample: "newest" }),
          listItem({ id: "sub_mid", sample: "middle" }),
          listItem({ id: "sub_old", sample: "oldest" }),
        ]}
        now={tenAmFiveMinutesIn}
      />,
    );

    const links = screen.getAllByRole("link").map((link) => link.textContent);
    expect(links).toEqual(["newest", "middle", "oldest"]);
  });

  it("names a run with no sample by a generic title and still links it", () => {
    render(
      <RunsTable
        runs={[listItem({ id: "sub_x", sample: null })]}
        now={tenAmFiveMinutesIn}
      />,
    );

    expect(screen.getByRole("link", { name: "Vaxpipe run (sub_x)" })).toHaveAttribute(
      "href",
      "/services/vaxpipe/runs/sub_x",
    );
  });

  it("shows the state as a labelled badge and the run id as code", () => {
    render(
      <RunsTable
        runs={[
          listItem({ id: "sub_f", sample: "failing", state: "FAILED" }),
        ]}
        now={tenAmFiveMinutesIn}
      />,
    );

    const row = rowFor("failing");
    expect(within(row).getByText("Failed")).toBeInTheDocument();
    expect(within(row).getByText("sub_f").tagName).toBe("TD");
    expect(within(row).getByText("sub_f")).toHaveClass("font-mono");
  });

  it("shows a finished run's duration from its timestamps, with no 'so far'", () => {
    render(
      <RunsTable
        runs={[
          listItem({
            sample: "done",
            state: "COMPLETED",
            createdAt: "2026-12-02T10:00:00Z",
            completedAt: "2026-12-02T10:07:30Z",
          }),
        ]}
        now={tenAmFiveMinutesIn}
      />,
    );

    const row = rowFor("done");
    expect(within(row).getByText("7m 30s")).toBeInTheDocument();
    expect(row).not.toHaveTextContent("so far");
  });

  it.each(["PENDING", "RUNNING", "running"])(
    "shows an active (%s) run's time since creation as 'so far'",
    (state) => {
      render(
        <RunsTable
          runs={[
            listItem({
              sample: "going",
              state,
              completedAt: null,
              createdAt: "2026-12-02T10:00:00Z",
            }),
          ]}
          now={tenAmFiveMinutesIn}
        />,
      );

      expect(within(rowFor("going")).getByText("5m 0s so far")).toBeInTheDocument();
    },
  );

  it("says 'just started' instead of '0s so far' for an active run's first second", () => {
    const created = Date.parse("2026-12-02T10:00:00Z");
    const going = listItem({
      sample: "fresh",
      state: "RUNNING",
      completedAt: null,
      createdAt: "2026-12-02T10:00:00Z",
    });
    const { rerender } = render(<RunsTable runs={[going]} now={created + 400} />);

    const row = rowFor("fresh");
    expect(within(row).getByText("just started")).toBeInTheDocument();
    expect(row).not.toHaveTextContent("so far");

    // A clock a little behind the server's: never negative, still just started.
    rerender(<RunsTable runs={[going]} now={created - 5_000} />);
    expect(within(rowFor("fresh")).getByText("just started")).toBeInTheDocument();

    rerender(<RunsTable runs={[going]} now={created + 999} />);
    expect(within(rowFor("fresh")).getByText("just started")).toBeInTheDocument();

    rerender(<RunsTable runs={[going]} now={created + 1_000} />);
    expect(within(rowFor("fresh")).getByText("1s so far")).toBeInTheDocument();
  });

  it("still shows a finished run's zero duration as 0s", () => {
    render(
      <RunsTable
        runs={[
          listItem({
            sample: "instant",
            state: "FAILED",
            createdAt: "2026-12-02T10:00:00Z",
            completedAt: "2026-12-02T10:00:00Z",
          }),
        ]}
        now={tenAmFiveMinutesIn}
      />,
    );

    const row = rowFor("instant");
    expect(within(row).getByText("0s")).toBeInTheDocument();
    expect(row).not.toHaveTextContent("just started");
  });

  it("shows a dash for a duration that cannot be known", () => {
    render(
      <RunsTable
        runs={[
          listItem({
            sample: "no-times",
            state: "FAILED",
            createdAt: null,
            completedAt: null,
          }),
        ]}
        now={tenAmFiveMinutesIn}
      />,
    );

    const row = rowFor("no-times");
    // Created and Duration are both unknown.
    expect(within(row).getAllByText("—")).toHaveLength(2);
  });

  it("shows no ticking duration for a state it does not know, since nothing is polling it", () => {
    render(
      <RunsTable
        runs={[
          listItem({
            sample: "odd",
            state: "SUSPENDED",
            completedAt: null,
          }),
        ]}
        now={tenAmFiveMinutesIn}
      />,
    );

    const row = rowFor("odd");
    expect(within(row).getByText("SUSPENDED")).toBeInTheDocument();
    expect(row).not.toHaveTextContent("so far");
    expect(within(row).getByText("—")).toBeInTheDocument();
  });

  it("names the table, and shows the caption it is given as a table caption", () => {
    render(
      <RunsTable
        runs={[listItem()]}
        now={tenAmFiveMinutesIn}
        caption="Showing the newest 1 runs"
      />,
    );

    expect(screen.getByRole("table", { name: "Vaxpipe runs" })).toBeInTheDocument();
    expect(screen.getByText("Showing the newest 1 runs").tagName).toBe("CAPTION");
  });

  it("has no caption unless it is given one", () => {
    render(<RunsTable runs={[listItem()]} now={tenAmFiveMinutesIn} />);

    expect(document.querySelector("caption")).toBeNull();
  });

  it("re-renders only the rows that are still going when the clock ticks", () => {
    const going = listItem({
      id: "sub_going",
      sample: "going",
      state: "RUNNING",
      createdAt: "2026-12-02T10:00:00Z",
      completedAt: null,
    });
    const done = listItem({
      id: "sub_done",
      sample: "done",
      state: "COMPLETED",
      createdAt: "2026-12-02T09:00:00Z",
      completedAt: "2026-12-02T09:07:30Z",
    });
    const failed = listItem({
      id: "sub_failed",
      sample: "failed",
      state: "FAILED",
      createdAt: "2026-12-02T08:00:00Z",
      completedAt: "2026-12-02T08:01:00Z",
    });
    const runs = [going, done, failed];
    const { rerender } = render(
      <RunsTable runs={runs} now={tenAmFiveMinutesIn} />,
    );
    expect(within(rowFor("going")).getByText("5m 0s so far")).toBeInTheDocument();
    vi.mocked(formatDate).mockClear();

    rerender(<RunsTable runs={runs} now={tenAmFiveMinutesIn + 1_000} />);

    // Only the going row read the new time, so only it was rendered again.
    expect(vi.mocked(formatDate).mock.calls.map(([date]) => date)).toEqual([
      "2026-12-02T10:00:00Z",
    ]);
    expect(within(rowFor("going")).getByText("5m 1s so far")).toBeInTheDocument();
    expect(within(rowFor("done")).getByText("7m 30s")).toBeInTheDocument();
    expect(within(rowFor("failed")).getByText("1m 0s")).toBeInTheDocument();
  });

  it("does not re-render a finished row for a tick, but does for a changed run", () => {
    const done = listItem({
      id: "sub_done",
      sample: "done",
      createdAt: "2026-12-02T09:00:00Z",
      completedAt: "2026-12-02T09:07:30Z",
    });
    const { rerender } = render(
      <RunsTable runs={[done]} now={tenAmFiveMinutesIn} />,
    );
    vi.mocked(formatDate).mockClear();

    rerender(<RunsTable runs={[done]} now={tenAmFiveMinutesIn + 5_000} />);
    expect(formatDate).not.toHaveBeenCalled();

    rerender(
      <RunsTable
        runs={[{ ...done, completedAt: "2026-12-02T09:09:00Z" }]}
        now={tenAmFiveMinutesIn + 5_000}
      />,
    );
    expect(formatDate).toHaveBeenCalledTimes(1);
    expect(within(rowFor("done")).getByText("9m 0s")).toBeInTheDocument();
  });
});
