import { gridRowAttributes } from "@/lib/grid/row-attributes";
import {
  headerCheckboxNext,
  pageCheckState,
  rangeIds,
  toggleId,
} from "@/lib/grid/selection";

const ids = ["a", "b", "c", "d"];

it("parity follows the page index", () => {
  expect(gridRowAttributes({ index: 41, selected: true, active: true })).toEqual({
    "data-parity": "odd",
    "data-selected": "true",
    "data-active": "true",
  });
  expect(gridRowAttributes({ index: 0, selected: false, active: false })).toEqual({
    "data-parity": "even",
  });
});

it("header keeps today's rule: some selects the rest, all clears", () => {
  expect([...headerCheckboxNext(ids, new Set(["b"]))].sort()).toEqual(ids);
  expect([...headerCheckboxNext(ids, new Set(ids))]).toEqual([]);
  expect(pageCheckState(ids, new Set(["b"]))).toBe("some");
  expect(pageCheckState(ids, new Set())).toBe("none");
  expect(pageCheckState(ids, new Set(ids))).toBe("all");
});

it("header clearing the page keeps selections from other pages", () => {
  expect([...headerCheckboxNext(ids, new Set([...ids, "z"]))]).toEqual(["z"]);
});

it("ranges inclusive in either direction", () => {
  expect(rangeIds(ids, "d", "b")).toEqual(["b", "c", "d"]);
  expect(rangeIds(ids, "a", "b")).toEqual(["a", "b"]);
  expect(rangeIds(ids, "a", "missing")).toEqual([]);
  expect(rangeIds(ids, "missing", "a")).toEqual([]);
  expect(rangeIds(ids, "c", "c")).toEqual(["c"]);
});

it("toggles", () => {
  expect([...toggleId(new Set(["a"]), "a")]).toEqual([]);
  expect([...toggleId(new Set(["a"]), "b")]).toEqual(["a", "b"]);
});
