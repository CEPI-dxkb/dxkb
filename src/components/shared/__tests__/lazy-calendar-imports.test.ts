import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { valueImportsMatching } from "@/test-helpers/static-imports";

const srcDir = resolve(__dirname, "../../..");
// The calendar (react-day-picker, which brings date-fns) loads on first open through `LazyCalendar`.
const calendarModule = /^(?:@\/components\/ui\/calendar|react-day-picker|date-fns(?:\/.*)?)$/;

const datePickers = [
  "app/advanced-search/influenza/influenza-search-sections.tsx",
  "components/jobs/jobs-date-filter.tsx",
];

describe("date pickers", () => {
  it("recognizes a static calendar or date-fns import and lets the lazy wrapper and type imports through", () => {
    const source = [
      'import { Calendar } from "@/components/ui/calendar";',
      'import { format } from "date-fns";',
      'import { LazyCalendar } from "@/components/shared/lazy-calendar";',
      'import type { DayPickerProps } from "react-day-picker";',
    ].join("\n");

    expect(valueImportsMatching(source, srcDir, calendarModule)).toEqual([
      "@/components/ui/calendar",
      "date-fns",
    ]);
  });

  it("load the calendar only through LazyCalendar", () => {
    const offenders = datePickers.flatMap((file) =>
      valueImportsMatching(
        readFileSync(join(srcDir, file), "utf8"),
        join(srcDir, file, ".."),
        calendarModule,
      ).map((specifier) => `${file}: ${specifier}`),
    );

    expect(offenders).toEqual([]);
  });
});
