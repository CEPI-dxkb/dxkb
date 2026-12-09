import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { JobMetadataCard } from "../job-metadata-card";
import type { ResolvedPathObject } from "@/lib/services/workspace/types";
import { msaResultPaths } from "@/lib/msa/result-paths";
import { msaViewerHref } from "@/lib/msa/viewer-url";

const routerPush = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({
  usePathname: () => "/workspace/user/home/TestJob",
  useRouter: () => ({ push: routerPush }),
}));

vi.mock("@/lib/jobs/formatting", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/jobs/formatting")>()),
  formatElapsedSeconds: vi.fn((s: number | undefined) =>
    s != null ? `${String(s)}s` : "—",
  ),
  formatUnixTimestamp: vi.fn((ts: number | undefined) =>
    ts != null ? `ts:${String(ts)}` : "—",
  ),
}));

vi.mock("@/lib/utils", () => ({
  cn: vi.fn((...args: unknown[]) => args.filter(Boolean).join(" ")),
}));

vi.mock("@/components/ui/collapsible", () => ({
  Collapsible: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  CollapsibleContent: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="collapsible-content">{children}</div>
  ),
  CollapsibleTrigger: ({ children }: { children: React.ReactNode }) => (
    <button data-testid="collapsible-trigger">{children}</button>
  ),
}));

vi.mock("@/components/ui/button", () => ({
  Button: ({
    children,
    onClick,
    ...props
  }: {
    children: React.ReactNode;
    onClick?: () => void;
    title?: string;
  }) => (
    <button onClick={onClick} {...props}>
      {children}
    </button>
  ),
}));

function makeMeta(
  overrides?: Partial<ResolvedPathObject>,
): ResolvedPathObject {
  return {
    name: "TestJob",
    type: "job_result",
    path: "/user/home/TestJob",
    creation_time: "2024-01-01",
    id: "job-123",
    owner_id: "user@bvbrc",
    size: 0,
    userMeta: {},
    sysMeta: {},
    jobSysMeta: {
      id: "meta-id-1",
      app: { id: "Homology", label: "Perform homology searches" },
      start_time: 1700000000,
      end_time: 1700003600,
      elapsed_time: 3600,
      parameters: { output_file: "result.fasta", recipe: "auto" },
    },
    taskData: undefined,
    ...overrides,
  };
}

describe("JobMetadataCard", () => {
  it("titles the job with its app's display name, not the backend label (DXKBCORE-409)", () => {
    render(<JobMetadataCard resolvedJobMeta={makeMeta()} />);
    expect(screen.getByText("BLAST Job Result")).toBeInTheDocument();
    expect(screen.queryByText(/Perform homology searches/)).toBeNull();
  });

  it("names a Viral Genome Tree job by its tree_type", () => {
    const meta = makeMeta({
      jobSysMeta: {
        app: { id: "GeneTree", label: "Gene tree" },
        parameters: { tree_type: "viral_genome" },
      },
    });
    render(<JobMetadataCard resolvedJobMeta={meta} />);
    expect(screen.getByText("Viral Genome Tree Job Result")).toBeInTheDocument();
  });

  it("renders job ID from jobSysMeta", () => {
    render(<JobMetadataCard resolvedJobMeta={makeMeta()} />);
    expect(screen.getByText("meta-id-1")).toBeInTheDocument();
  });

  it("falls back to taskData.task_id when jobSysMeta.id is missing", () => {
    const meta = makeMeta({
      jobSysMeta: {},
      taskData: { task_id: "task-456" },
    });
    render(<JobMetadataCard resolvedJobMeta={meta} />);
    expect(screen.getByText("task-456")).toBeInTheDocument();
  });

  it("shows em-dash when no job ID is available", () => {
    const meta = makeMeta({
      jobSysMeta: {},
      taskData: undefined,
    });
    render(<JobMetadataCard resolvedJobMeta={meta} />);
    const jobIdValue = screen.getByText("Job ID").nextElementSibling;
    expect(jobIdValue).toHaveTextContent("—");
  });

  it("renders elapsed time", () => {
    render(<JobMetadataCard resolvedJobMeta={makeMeta()} />);
    expect(screen.getByText("3600s")).toBeInTheDocument();
  });

  it("renders start and end timestamps", () => {
    render(<JobMetadataCard resolvedJobMeta={makeMeta()} />);
    expect(screen.getByText("ts:1700000000")).toBeInTheDocument();
    expect(screen.getByText("ts:1700003600")).toBeInTheDocument();
  });

  it("falls back to taskData's app id for the name", () => {
    const meta = makeMeta({
      jobSysMeta: {},
      taskData: { app_id: "MetaCATS" },
    });
    render(<JobMetadataCard resolvedJobMeta={meta} />);
    expect(screen.getByText("Meta-CATS Job Result")).toBeInTheDocument();
  });

  it("falls back to resolvedJobMeta.name for app label", () => {
    const meta = makeMeta({
      jobSysMeta: {},
      taskData: undefined,
    });
    render(<JobMetadataCard resolvedJobMeta={meta} />);
    expect(screen.getByText("TestJob Job Result")).toBeInTheDocument();
  });

  describe("the job page button", () => {
    beforeEach(() => {
      routerPush.mockClear();
    });

    it("opens the job page of an app that has a result view", async () => {
      const user = userEvent.setup();
      const meta = makeMeta({
        jobSysMeta: { id: "21474836", app: { id: "Homology", label: "Homology" } },
      });
      render(<JobMetadataCard resolvedJobMeta={meta} />);

      await user.click(
        screen.getByRole("button", { name: "View BLAST results" }),
      );

      expect(routerPush).toHaveBeenCalledWith("/jobs/21474836");
    });

    it("uses the task id when the job metadata has none", async () => {
      const user = userEvent.setup();
      const meta = makeMeta({
        jobSysMeta: {},
        taskData: { task_id: "task-456", app_id: "Homology" },
      });
      render(<JobMetadataCard resolvedJobMeta={meta} />);

      await user.click(
        screen.getByRole("button", { name: "View BLAST results" }),
      );

      expect(routerPush).toHaveBeenCalledWith("/jobs/task-456");
    });

    it("is absent for an app without a result view", () => {
      const meta = makeMeta({
        jobSysMeta: {
          id: "21474836",
          app: { id: "GenomeAssembly2", label: "Genome Assembly" },
        },
      });
      render(<JobMetadataCard resolvedJobMeta={meta} />);

      expect(
        screen.queryByRole("button", { name: /^View .* results$/ }),
      ).toBeNull();
    });

    it("is absent when no job id is known", () => {
      const meta = makeMeta({
        jobSysMeta: { app: { id: "Homology", label: "Homology" } },
        taskData: undefined,
      });
      render(<JobMetadataCard resolvedJobMeta={meta} />);

      expect(
        screen.queryByRole("button", { name: /^View .* results$/ }),
      ).toBeNull();
    });
  });

  it("shows a report job's actions when the annotation genome id is an empty string", () => {
    const meta = makeMeta({
      jobSysMeta: {
        id: "meta-id-1",
        app: { id: "GenomeAssembly2", label: "Genome Assembly" },
        output_files: [["/user/home/.TestJob/run_assembly_report.html", "node-1"]],
      },
    });
    render(<JobMetadataCard resolvedJobMeta={meta} annotationGenomeId="" />);

    expect(screen.getByRole("link", { name: "Report" })).toBeInTheDocument();
    // An empty id is not a genome: no genome actions.
    expect(screen.queryByRole("button", { name: "CDS" })).toBeNull();
  });
});

describe("JobMetadataCard report link", () => {
  it("opens the report in the in-app report page, not the bare file route", () => {
    render(
      <JobMetadataCard
        resolvedJobMeta={makeMeta({
          jobSysMeta: {
            id: "meta-id-1",
            app: { id: "GenomeAssembly2", label: "Genome Assembly" },
            output_files: [
              ["/user/home/.TestJob/TestJob_contigs.fasta", "contigs"],
              ["/user/home/.TestJob/TestJob_assembly_report.html", "html"],
            ],
          },
        })}
      />,
    );

    const report = screen.getByRole("link", { name: "Report" });
    // `back` is this job's page, so the report returns to the view it came from.
    expect(report).toHaveAttribute(
      "href",
      "/viewer/report/user/home/.TestJob/TestJob_assembly_report.html?back=/workspace/user/home/TestJob",
    );
    expect(report).not.toHaveAttribute("target");
  });

  it("links a Protein Structure Prediction job to its report.html", () => {
    render(
      <JobMetadataCard
        resolvedJobMeta={makeMeta({
          jobSysMeta: {
            id: "meta-id-1",
            app: { id: "PredictStructure", label: "Predict structure" },
            output_files: [
              ["/user/home/.TestJob/reports/summary.html", "html"],
              ["/user/home/.TestJob/report.html", "html"],
            ],
          },
        })}
      />,
    );

    expect(screen.getByRole("link", { name: "Report" })).toHaveAttribute(
      "href",
      "/viewer/report/user/home/.TestJob/report.html?back=/workspace/user/home/TestJob",
    );
  });

  it("offers a FrustraMPNN job's plotly heatmap as its report without a registered app id", () => {
    // FrustraMPNN has no entry in `reportAppIds` or `reportFileMatchers`: the report button and
    // `findReportPath` both fall back to the first `.html` output, and the CSV and SVG are skipped.
    render(
      <JobMetadataCard
        resolvedJobMeta={makeMeta({
          jobSysMeta: {
            id: "meta-id-1",
            app: { id: "FrustraMPNN", label: "FrustraMPNN" },
            output_files: [
              ["/user/home/.TestJob/frustrampnn.out.csv", "csv"],
              ["/user/home/.TestJob/frustrampnn.out.frustr.heatmap.svg", "svg"],
              ["/user/home/.TestJob/frustrampnn.out.plotly.heatmap.html", "html"],
            ],
          },
        })}
      />,
    );

    expect(screen.getByRole("link", { name: "Report" })).toHaveAttribute(
      "href",
      "/viewer/report/user/home/.TestJob/frustrampnn.out.plotly.heatmap.html?back=/workspace/user/home/TestJob",
    );
  });
});

describe("JobMetadataCard MSA alignment link", () => {
  const msaMeta = (
    jobSysMeta: NonNullable<ResolvedPathObject["jobSysMeta"]> = {},
    taskData?: ResolvedPathObject["taskData"],
  ) =>
    makeMeta({
      jobSysMeta: {
        id: "meta-id-1",
        app: { id: "MSA", label: "Multiple Sequence Alignment" },
        start_time: 1700000000,
        end_time: 1700003600,
        parameters: {
          output_path: "/user@bvbrc/home/My Jobs",
          output_file: "Ftsl",
        },
        ...jobSysMeta,
      },
      taskData,
    });

  it("opens the finished job's alignment in the MSA viewer, in a new tab, leaving the viewer to derive the tree", () => {
    render(<JobMetadataCard resolvedJobMeta={msaMeta()} />);

    const paths = msaResultPaths("/user@bvbrc/home/My Jobs", "Ftsl");
    const link = screen.getByRole("link", { name: /View alignment/ });
    expect(link).toHaveTextContent("View alignment");
    expect(screen.getByText("(opens in a new tab)")).toHaveClass("sr-only");
    expect(link).toContainElement(screen.getByText("(opens in a new tab)"));
    expect(link).toHaveAttribute("href", msaViewerHref(paths.alignment));
    // No ?tree=: an explicit tree would turn a missing FastTree file into a
    // destructive alert instead of the derived tree's muted note.
    expect(link).toHaveAttribute(
      "href",
      "/viewer/msa/user@bvbrc/home/My%20Jobs/.Ftsl/Ftsl.afa",
    );
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("takes the end time from the task data when the job metadata has none", () => {
    render(
      <JobMetadataCard
        resolvedJobMeta={msaMeta({ end_time: undefined }, { end_time: 1700003600 })}
      />,
    );
    expect(
      screen.getByRole("link", { name: /View alignment/ }),
    ).toBeInTheDocument();
  });

  it("is absent for an app that is not MSA", () => {
    render(
      <JobMetadataCard
        resolvedJobMeta={msaMeta({
          app: { id: "GeneTree", label: "Gene tree" },
        })}
      />,
    );
    expect(screen.queryByRole("link", { name: /View alignment/ })).toBeNull();
  });

  it("is absent while the job has not finished", () => {
    render(
      <JobMetadataCard
        resolvedJobMeta={msaMeta({ end_time: undefined })}
      />,
    );
    expect(screen.queryByRole("link", { name: /View alignment/ })).toBeNull();
  });

  it("is absent for a job that recorded a failure", () => {
    render(<JobMetadataCard resolvedJobMeta={msaMeta({ success: 0 })} />);
    expect(screen.queryByRole("link", { name: /View alignment/ })).toBeNull();
  });

  it.each([
    ["output_path", { output_file: "Ftsl" }],
    ["output_file", { output_path: "/user@bvbrc/home/My Jobs" }],
  ])("is absent when the job did not record its %s", (_name, parameters) => {
    render(<JobMetadataCard resolvedJobMeta={msaMeta({ parameters })} />);
    expect(screen.queryByRole("link", { name: /View alignment/ })).toBeNull();
  });
});

describe("JobMetadataCard ProteinMPNN alignment link", () => {
  const alignmentPath = "/user@bvbrc/home/My Jobs/.Design/seqs/1ABC.fasta";
  const proteinMpnnMeta = (
    jobSysMeta: NonNullable<ResolvedPathObject["jobSysMeta"]> = {},
    taskData?: ResolvedPathObject["taskData"],
  ) =>
    makeMeta({
      jobSysMeta: {
        id: "meta-id-1",
        app: { id: "StructureSequencePrediction", label: "Sequence design" },
        start_time: 1700000000,
        end_time: 1700003600,
        parameters: {
          output_path: "/user@bvbrc/home/My Jobs",
          output_file: "Design",
        },
        output_files: [
          ["/user@bvbrc/home/My Jobs/.Design/seqs/1ABC.fa", "feature_protein_fasta"],
          [alignmentPath, "aligned_protein_fasta"],
        ],
        ...jobSysMeta,
      },
      taskData,
    });

  it("opens the alignment the job recorded in the MSA viewer, in a new tab", () => {
    render(<JobMetadataCard resolvedJobMeta={proteinMpnnMeta()} />);

    const link = screen.getByRole("link", { name: /View alignment/ });
    expect(link).toHaveTextContent("View alignment");
    expect(link).toContainElement(screen.getByText("(opens in a new tab)"));
    expect(link).toHaveAttribute("href", msaViewerHref(alignmentPath));
    expect(link).toHaveAttribute(
      "href",
      "/viewer/msa/user@bvbrc/home/My%20Jobs/.Design/seqs/1ABC.fasta",
    );
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("takes the end time from the task data when the job metadata has none", () => {
    render(
      <JobMetadataCard
        resolvedJobMeta={proteinMpnnMeta(
          { end_time: undefined },
          { end_time: 1700003600 },
        )}
      />,
    );
    expect(
      screen.getByRole("link", { name: /View alignment/ }),
    ).toBeInTheDocument();
  });

  it("is absent while the job has not finished", () => {
    render(
      <JobMetadataCard
        resolvedJobMeta={proteinMpnnMeta({ end_time: undefined })}
      />,
    );
    expect(screen.queryByRole("link", { name: /View alignment/ })).toBeNull();
  });

  it("is absent for a job that recorded a failure", () => {
    render(<JobMetadataCard resolvedJobMeta={proteinMpnnMeta({ success: 0 })} />);
    expect(screen.queryByRole("link", { name: /View alignment/ })).toBeNull();
  });

  it.each([
    ["no output files", { output_files: undefined }],
    ["an empty output file list", { output_files: [] }],
    [
      "only a .fa file under seqs/",
      {
        output_files: [
          ["/user@bvbrc/home/My Jobs/.Design/seqs/1ABC.fa", "feature_protein_fasta"],
        ] as [string, string][],
      },
    ],
    [
      "a .fasta file outside seqs/",
      {
        output_files: [
          ["/user@bvbrc/home/My Jobs/.Design/1ABC.fasta", "aligned_protein_fasta"],
        ] as [string, string][],
      },
    ],
  ])("is absent when the job recorded %s", (_name, jobSysMeta) => {
    render(<JobMetadataCard resolvedJobMeta={proteinMpnnMeta(jobSysMeta)} />);
    expect(screen.queryByRole("link", { name: /View alignment/ })).toBeNull();
  });

  it("is absent for an unrelated app that recorded a seqs/ alignment", () => {
    render(
      <JobMetadataCard
        resolvedJobMeta={proteinMpnnMeta({
          app: { id: "GeneTree", label: "Gene tree" },
        })}
      />,
    );
    expect(screen.queryByRole("link", { name: /View alignment/ })).toBeNull();
  });

  it("keeps an MSA job on its own result path even when it recorded a seqs/ file", () => {
    render(
      <JobMetadataCard
        resolvedJobMeta={proteinMpnnMeta({
          app: { id: "MSA", label: "Multiple Sequence Alignment" },
        })}
      />,
    );
    const link = screen.getByRole("link", { name: /View alignment/ });
    expect(link).toHaveAttribute(
      "href",
      msaViewerHref(msaResultPaths("/user@bvbrc/home/My Jobs", "Design").alignment),
    );
  });
});
