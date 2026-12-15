import { http, HttpResponse } from "msw";

import { server } from "@/test-helpers/msw-server";
import { fetchMinhashGenomeDetails, minhashBodyError } from "../minhash";

const websiteApi = "https://www.bv-brc.test/api";

beforeEach(() => {
  vi.stubEnv("BVBRC_WEBSITE_API_URL", websiteApi);
  vi.stubEnv("INTERNAL_API_ORIGIN", "");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("minhashBodyError", () => {
  it.each([
    [{ error: "plain text" }, "plain text"],
    [{ error: { message: "nested message" } }, "nested message"],
    [{ error: { code: 7 } }, '{"code":7}'],
    [{ error: 42 }, "42"],
    [{ error: null }, null],
    [{ error: "" }, null],
    [{ error: false }, null],
    [{ result: [] }, null],
    ["not an object", null],
    [null, null],
  ])("reads the error of %j as %j", (body, expected) => {
    expect(minhashBodyError(body)).toBe(expected);
  });
});

describe("fetchMinhashGenomeDetails answer shapes", () => {
  function answer(body: BodyInit, contentType: string) {
    server.use(
      http.post(
        `${websiteApi}/genome/`,
        () => new HttpResponse(body, { headers: { "Content-Type": contentType } }),
      ),
    );
  }

  it("parses a CSV answer into string records", async () => {
    answer(
      "genome_id,genome_name\n83332.12,Mycobacterium tuberculosis\n511145.12,Escherichia coli\n",
      "text/csv",
    );

    await expect(
      fetchMinhashGenomeDetails(["83332.12", "511145.12"], "token"),
    ).resolves.toEqual([
      { genome_id: "83332.12", genome_name: "Mycobacterium tuberculosis" },
      { genome_id: "511145.12", genome_name: "Escherichia coli" },
    ]);
  });

  it("answers an empty CSV body with no records", async () => {
    answer("  \n", "text/csv");

    await expect(
      fetchMinhashGenomeDetails(["83332.12"], "token"),
    ).resolves.toEqual([]);
  });

  it.each([
    ["items", { items: [{ genome_id: "1.1", genome_length: 5 }] }],
    ["results", { results: [{ genome_id: "1.1", genome_length: 5 }] }],
    ["a bare array", [{ genome_id: "1.1", genome_length: 5 }]],
  ])("reads the records from %s and stringifies every value", async (_label, body) => {
    answer(JSON.stringify(body), "application/json");

    await expect(
      fetchMinhashGenomeDetails(["1.1"], "token"),
    ).resolves.toEqual([{ genome_id: "1.1", genome_length: "5" }]);
  });

  it("answers an envelope with neither list as no records", async () => {
    answer(JSON.stringify({ other: [] }), "application/json");

    await expect(
      fetchMinhashGenomeDetails(["1.1"], "token"),
    ).resolves.toEqual([]);
  });
});
