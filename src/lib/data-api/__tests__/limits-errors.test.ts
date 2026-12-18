import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { valueImportsMatching } from "@/test-helpers/static-imports";

import {
  DataApiValidationError,
  deriveResourceFields,
  isDataResource,
} from "../errors";
import {
  isDataApiIdentifier,
  maxFields,
  maxIdentifierLength,
  maxSelectedRows,
  pageSize,
  positiveIntegerIdPattern,
} from "../limits";

const srcRoot = resolve(__dirname, "../../..");

describe("data-api/limits and data-api/errors", () => {
  it("exports positive numeric limits", () => {
    expect(pageSize).toBe(200);
    expect(maxSelectedRows).toBe(500);
    expect(maxFields).toBe(200);
    expect(maxIdentifierLength).toBe(1_000);
  });

  it("accepts an identifier of 1 to maxIdentifierLength characters", () => {
    expect(isDataApiIdentifier("sample/1")).toBe(true);
    expect(isDataApiIdentifier("x".repeat(maxIdentifierLength))).toBe(true);
    expect(isDataApiIdentifier("")).toBe(false);
    expect(isDataApiIdentifier("x".repeat(maxIdentifierLength + 1))).toBe(false);
  });

  it("matches only digit strings with a non-zero digit as a positive integer id", () => {
    expect(positiveIntegerIdPattern.test("00042")).toBe(true);
    expect(positiveIntegerIdPattern.test("562")).toBe(true);
    expect(positiveIntegerIdPattern.test("0")).toBe(false);
    expect(positiveIntegerIdPattern.test("1.5")).toBe(false);
    expect(positiveIntegerIdPattern.test("-1")).toBe(false);
    expect(positiveIntegerIdPattern.test("")).toBe(false);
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
