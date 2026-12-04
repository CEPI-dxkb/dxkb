import { buildRunList } from "../run-list";

const user = { userId: "user@bvbrc" };

function row(id: string, extra: Record<string, unknown> = {}) {
  return { id, state: "RUNNING", workflow_name: "vaxpipe", ...extra };
}

describe("buildRunList", () => {
  it("keeps only workflows whose name starts with vaxpipe", () => {
    const runs = buildRunList(
      [
        row("sub_1", { workflow_name: "vaxpipe-v2" }),
        row("sub_2", { workflow_name: "blast" }),
        row("sub_3", { workflow_name: "VaxPipe" }),
        row("sub_4", { workflow_name: "my-vaxpipe" }),
        row("sub_5", { workflow_name: null }),
      ],
      user,
    );

    expect(runs.map((run) => run.id)).toEqual(["sub_1", "sub_3"]);
  });

  it("sorts newest first with undated runs last", () => {
    const runs = buildRunList(
      [
        row("sub_undated"),
        row("sub_old", { created_at: "2026-11-01T00:00:00Z" }),
        row("sub_bad", { created_at: "not a date" }),
        row("sub_new", { created_at: "2026-12-01T00:00:00Z" }),
        row("sub_mid", { created_at: "2026-11-15T00:00:00Z" }),
      ],
      user,
    );

    expect(runs.map((run) => run.id)).toEqual([
      "sub_new",
      "sub_mid",
      "sub_old",
      "sub_undated",
      "sub_bad",
    ]);
  });

  it("lists a run once, from the first row of its id, in the order the rows were read", () => {
    const runs = buildRunList(
      [
        row("sub_a", { created_at: "2026-11-01T00:00:00Z", state: "RUNNING" }),
        row("sub_b", { created_at: "2026-12-01T00:00:00Z" }),
        // The same page read again, as a GoWe that ignores `offset` answers it.
        row("sub_a", { created_at: "2026-11-01T00:00:00Z", state: "COMPLETED" }),
        row("sub_b", { created_at: "2026-12-01T00:00:00Z" }),
        row("sub_undated"),
        row("sub_undated"),
      ],
      user,
    );

    expect(runs.map((run) => run.id)).toEqual(["sub_b", "sub_a", "sub_undated"]);
    expect(runs.find((run) => run.id === "sub_a")?.state).toBe("RUNNING");
  });

  it("keeps the first row of an id that passes the filters, not one that was dropped", () => {
    const runs = buildRunList(
      [
        row("sub_x", { submitted_by: "someone@bvbrc" }),
        row("sub_x", { submitted_by: "user@bvbrc" }),
      ],
      user,
    );

    expect(runs.map((run) => run.id)).toEqual(["sub_x"]);
  });

  it("drops other users' runs by bare name and keeps runs without an owner", () => {
    const rows = [
      row("sub_mine_realm", { submitted_by: "user@patricbrc.org" }),
      row("sub_mine_bare", { submitted_by: "User" }),
      row("sub_other", { submitted_by: "someone@bvbrc" }),
      row("sub_prefix", { submitted_by: "user2@bvbrc" }),
      row("sub_unowned"),
    ];

    expect(buildRunList(rows, user).map((run) => run.id)).toEqual([
      "sub_mine_realm",
      "sub_mine_bare",
      "sub_unowned",
    ]);
    expect(buildRunList(rows, { userId: "user" }).map((run) => run.id)).toEqual([
      "sub_mine_realm",
      "sub_mine_bare",
      "sub_unowned",
    ]);
  });

  it("maps the list fields with sample precedence", () => {
    const runs = buildRunList(
      [
        row("sub_1", {
          state: "COMPLETED",
          created_at: "2026-12-01T10:00:00Z",
          completed_at: "2026-12-01T11:00:00Z",
          labels: { sample: "from-labels" },
          inputs: { sample: "from-inputs" },
        }),
        row("sub_2", {
          created_at: "2026-11-01T10:00:00Z",
          labels: {},
          inputs: { sample: "from-inputs" },
        }),
        row("sub_3", { state: 5, workflow_name: "vaxpipe", created_at: "2026-10-01T00:00:00Z" }),
      ],
      user,
    );

    expect(runs).toEqual([
      {
        id: "sub_1",
        state: "COMPLETED",
        sample: "from-labels",
        outputName: null,
        workflowName: "vaxpipe",
        createdAt: "2026-12-01T10:00:00Z",
        completedAt: "2026-12-01T11:00:00Z",
      },
      {
        id: "sub_2",
        state: "RUNNING",
        sample: "from-inputs",
        outputName: null,
        workflowName: "vaxpipe",
        createdAt: "2026-11-01T10:00:00Z",
        completedAt: null,
      },
      {
        id: "sub_3",
        state: "UNKNOWN",
        sample: null,
        outputName: null,
        workflowName: "vaxpipe",
        createdAt: "2026-10-01T00:00:00Z",
        completedAt: null,
      },
    ]);
  });

  it("names the output after the last segment of the row's output folder", () => {
    const runs = buildRunList(
      [
        row("sub_three", {
          output_destination: "ws:///user@bvbrc/home/Vaxpipe/my output/",
        }),
        row("sub_two", { output_destination: "ws://user@bvbrc/home/run2" }),
        row("sub_none"),
        row("sub_other", { output_destination: "file:///tmp/out" }),
        row("sub_walk", { output_destination: "ws:///user@bvbrc/../x" }),
        row("sub_number", { output_destination: 7 }),
      ],
      user,
    );

    expect(
      Object.fromEntries(runs.map((run) => [run.id, run.outputName])),
    ).toEqual({
      sub_three: "my output",
      sub_two: "run2",
      sub_none: null,
      sub_other: null,
      sub_walk: null,
      sub_number: null,
    });
  });

  it("skips rows that are not records or have no id", () => {
    expect(
      buildRunList([null, "x", [], { workflow_name: "vaxpipe" }, row("sub_ok")], user).map(
        (run) => run.id,
      ),
    ).toEqual(["sub_ok"]);
  });
});
