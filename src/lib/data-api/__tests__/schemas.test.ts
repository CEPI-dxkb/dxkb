import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { valueImportsMatching } from "@/test-helpers/static-imports";
import { ppiGraphRecordSchema } from "@/lib/interactions/schema";
import { proteinFeatureViewRecordSchema } from "@/lib/protein-feature-view/schema";
import { strainViewRecordSchema } from "@/lib/strain-view/schema";
import {
  experimentRecordSchema,
  taxonomyRecordSchema,
} from "../schemas";

const srcRoot = resolve(__dirname, "../../..");

describe("data-api and view schema zod-mini migration", () => {
  it.each([
    "lib/data-api/schemas.ts",
    "lib/data-api/types.ts",
    "lib/strain-view/schema.ts",
    "lib/protein-feature-view/schema.ts",
    "lib/interactions/schema.ts",
    "lib/interactions/use-interactions.ts",
    "lib/taxonomy-view/schema.ts",
  ])("%s does not import classic zod", (relPath) => {
    const filePath = resolve(srcRoot, relPath);
    const source = readFileSync(filePath, "utf8");
    expect(
      valueImportsMatching(source, dirname(filePath), /^zod$/),
    ).toEqual([]);
  });

  it.each([
    "lib/epitope-view/index.ts",
    "lib/experiment-view/index.ts",
    "lib/feature-view/index.ts",
    "lib/serology-view/index.ts",
    "lib/strain-view/index.ts",
    "lib/surveillance-view/index.ts",
    "lib/taxonomy-view/index.ts",
  ])("%s does not value-reexport ./schema", (relPath) => {
    const filePath = resolve(srcRoot, relPath);
    const source = readFileSync(filePath, "utf8");
    expect(
      valueImportsMatching(source, dirname(filePath), /\/schema$/),
    ).toEqual([]);
  });

  it("normalizes numeric taxon_id and rejects non-positive values with a clear message", () => {
    expect(
      taxonomyRecordSchema.parse({ taxon_id: 11520, extra_field: "kept" }),
    ).toEqual({ taxon_id: "11520", extra_field: "kept" });

    const zeroString = taxonomyRecordSchema.safeParse({ taxon_id: "0" });
    expect(zeroString.success).toBe(false);
    if (!zeroString.success) {
      expect(zeroString.error.issues[0]?.message).toBe(
        "taxon_id must be a positive integer",
      );
    }

    expect(taxonomyRecordSchema.safeParse({ taxon_id: 0 }).success).toBe(false);
    expect(taxonomyRecordSchema.safeParse({ taxon_id: 1.5 }).success).toBe(
      false,
    );
  });

  it("validates experiment exp_id with positive digits only", () => {
    expect(experimentRecordSchema.safeParse({ exp_id: "00042" }).success).toBe(
      true,
    );
    expect(experimentRecordSchema.safeParse({ exp_id: "0" }).success).toBe(
      false,
    );
    expect(experimentRecordSchema.safeParse({ exp_id: "" }).success).toBe(
      false,
    );
  });

  it("keeps loose passthrough fields on z.extend view and interactions schemas", () => {
    expect(
      strainViewRecordSchema.parse({
        id: "strain-1",
        strain: "A/California/07/2009",
        custom_col: 42,
      }),
    ).toMatchObject({ id: "strain-1", custom_col: 42 });

    expect(
      proteinFeatureViewRecordSchema.parse({
        id: "pf-1",
        patric_id: "fig|83332.12.peg.1",
        custom_col: "ok",
      }),
    ).toMatchObject({ id: "pf-1", patric_id: "fig|83332.12.peg.1", custom_col: "ok" });

    expect(
      ppiGraphRecordSchema.parse({
        id: "ppi-1",
        interactor_a: "P1",
        interactor_b: "P2",
        custom_col: true,
      }),
    ).toMatchObject({ id: "ppi-1", interactor_a: "P1", interactor_b: "P2", custom_col: true });
  });
});
