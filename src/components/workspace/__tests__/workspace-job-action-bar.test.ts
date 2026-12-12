import type { WorkspaceItem } from "@/lib/services/workspace/domain";
import type { ResolvedPathObject } from "@/lib/services/workspace/types";
import { extractAnnotationGenomeId } from "../workspace-job-action-bar";

function jobMeta(
  appId: string,
  outputFiles: [string, string][],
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
      app: { id: appId, label: appId },
      output_files: outputFiles,
    },
  };
}

describe("extractAnnotationGenomeId", () => {
  function annotationMeta({
    sysMeta = {},
    parameters,
    outputFiles = [],
  }: {
    sysMeta?: Record<string, unknown>;
    parameters?: Record<string, unknown>;
    outputFiles?: [string, string][];
  }): ResolvedPathObject {
    return {
      ...jobMeta("GenomeAnnotation", outputFiles),
      sysMeta,
      jobSysMeta: {
        id: "meta-id-1",
        app: { id: "GenomeAnnotation", label: "GenomeAnnotation" },
        parameters,
        output_files: outputFiles,
      },
    };
  }

  function item(name: string): WorkspaceItem {
    return {
      id: name,
      name,
      path: `/user/home/.TestJob/${name}`,
      type: "unspecified",
      size: 0,
    };
  }

  it("takes the genome id the job recorded in its output before any other source", () => {
    const meta = annotationMeta({
      sysMeta: { job_output: { genome_id: "511145.12" }, genome_id: "83332.1" },
      parameters: { genome_id: "1280.5" },
      outputFiles: [["/user/home/.TestJob/1773.9.genome", "genome"]],
    });

    expect(
      extractAnnotationGenomeId(meta, [item("562.3.contigs.fasta")]),
    ).toBe("511145.12");
  });

  it("falls back to the system metadata, then the job parameters", () => {
    expect(
      extractAnnotationGenomeId(
        annotationMeta({
          sysMeta: { job_output: { genome_id: "" }, genome_id: "83332.1" },
          parameters: { genome_id: "1280.5" },
        }),
        [],
      ),
    ).toBe("83332.1");

    expect(
      extractAnnotationGenomeId(
        annotationMeta({ parameters: { genome_id: "1280.5" } }),
        [item("562.3.contigs.fasta")],
      ),
    ).toBe("1280.5");
  });

  it("reads the id from the first job item named after a genome", () => {
    const meta = annotationMeta({
      outputFiles: [["/user/home/.TestJob/1773.9.genome", "genome"]],
    });

    expect(
      extractAnnotationGenomeId(meta, [
        item("annotation.log"),
        item("562.3.contigs.fasta"),
        item("1280.5.feature_protein.fasta"),
      ]),
    ).toBe("562.3");
  });

  it("reads the id from a recorded output file's name when no item carries one", () => {
    const meta = annotationMeta({
      outputFiles: [
        ["/user/home/.TestJob/annotation.log", "log"],
        ["/user/home/.TestJob/1773.9.genome", "genome"],
      ],
    });

    expect(extractAnnotationGenomeId(meta, [item("annotation.log")])).toBe(
      "1773.9",
    );
  });

  it("finds no genome when no source names one", () => {
    const meta = annotationMeta({
      outputFiles: [["/user/home/.TestJob/annotation.log", "log"]],
    });

    expect(
      extractAnnotationGenomeId(meta, [
        item("annotation.log"),
        item("genome.gff"),
        item("bowtie2.3.log"),
      ]),
    ).toBeNull();
  });
});
