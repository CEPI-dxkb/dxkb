import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { valueImportsMatching } from "@/test-helpers/static-imports";

import {
  booleanFilterValues,
  DataApiValidationError,
  deriveResourceFields,
  isDataResource,
} from "../errors";
import {
  maxFields,
  maxIdentifierLength,
  maxSelectedRows,
  pageSize,
} from "../limits";

const srcRoot = resolve(__dirname, "../../..");

describe("data-api/limits and data-api/errors", () => {
  it("exports positive numeric limits", () => {
    expect(pageSize).toBe(200);
    expect(maxSelectedRows).toBe(500);
    expect(maxFields).toBe(200);
    expect(maxIdentifierLength).toBe(1_000);
  });

  it("constructs DataApiValidationError with status 400", () => {
    const error = new DataApiValidationError("Invalid filter");
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe("DataApiValidationError");
    expect(error.status).toBe(400);
    expect(error.message).toBe("Invalid filter");
  });

  it("recognizes valid DataResource names and rejects unknown values", () => {
    expect(isDataResource("genome")).toBe(true);
    expect(isDataResource("sp_gene")).toBe(true);
    expect(isDataResource("not_a_resource")).toBe(false);
    expect(isDataResource("toString")).toBe(false);
  });

  it("returns closed boolean filter values only for boolean fields", () => {
    expect(booleanFilterValues(["public", "genome_name", "taxon_id"])).toEqual({
      public: ["true", "false"],
    });
  });

  it("derives resource fields from a single DataFieldMap without other resources", () => {
    const derived = deriveResourceFields("strain", {
      species: {
        label: "Species",
        field: "species",
        hidden: false,
        group: "Taxonomy",
        facet: true,
      },
      taxon_lineage_ids: {
        label: "Lineage IDs",
        field: "taxon_lineage_ids",
        hidden: true,
        group: "Taxonomy",
      },
      collection_year: {
        label: "Year",
        field: "collection_year",
        hidden: false,
        group: "Metadata",
      },
    });

    expect(derived.id).toBeDefined();
    expect(derived.species).toMatchObject({
      type: "string",
      cardinality: "scalar",
      sortable: true,
      facet: true,
    });
    expect(derived.taxon_lineage_ids).toMatchObject({
      cardinality: "multiple",
      sortable: false,
    });
    expect(derived.collection_year.operators).toContain("ge");
    expect(() => deriveResourceFields("unknown_resource")).toThrow(
      DataApiValidationError,
    );
  });

  it.each([
    "lib/data-api/limits.ts",
    "lib/data-api/errors.ts",
    "lib/data-api/selected-rows.ts",
    "lib/views/child-collection-state.ts",
    "lib/views/field-metadata.ts",
  ])("%s does not import zod, resources, schemas, validation, or datafields", (relPath) => {
    const filePath = resolve(srcRoot, relPath);
    const source = readFileSync(filePath, "utf8");
    const forbidden =
      /^zod(?:\/|$)|^@\/lib\/data-api\/(?:resources|schemas|validation)$|^@\/lib\/data-api$|^@\/constants\/datafields\//;
    expect(valueImportsMatching(source, dirname(filePath), forbidden)).toEqual(
      [],
    );
  });
});
