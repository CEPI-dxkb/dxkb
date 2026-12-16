import { DataApiValidationError } from "@/lib/data-api/resources";

import { buildInfluenzaSearch } from "../build-query";
import { defaultFluSearchState } from "../types";

vi.mock("@/lib/data-api/rql", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/data-api/rql")>();
  return { ...original, validateRql: vi.fn(original.validateRql) };
});

describe("buildInfluenzaSearch, validator failures", () => {
  it("keeps the validator's own message", async () => {
    const { validateRql } = await import("@/lib/data-api/rql");
    vi.mocked(validateRql).mockImplementationOnce(() => {
      throw new DataApiValidationError("Field made_up is not allowed for genome.");
    });

    expect(buildInfluenzaSearch(defaultFluSearchState)).toEqual({
      ok: false,
      errors: ["Field made_up is not allowed for genome."],
    });
  });

  it("does not hide a failure that is not a validation error", async () => {
    const { validateRql } = await import("@/lib/data-api/rql");
    vi.mocked(validateRql).mockImplementationOnce(() => {
      throw new TypeError("not a validation failure");
    });

    expect(() => buildInfluenzaSearch(defaultFluSearchState)).toThrow("not a validation failure");
  });
});
