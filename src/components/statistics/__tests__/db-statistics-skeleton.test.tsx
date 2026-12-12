import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import DBStatisticsSkeleton from "@/components/statistics/db-statistics-skeleton";
import { dbStatisticsDefinitions } from "@/lib/services/statistics";

describe("DBStatisticsSkeleton", () => {
  it("renders one placeholder cell per statistic inside the same frame as the real section", () => {
    render(<DBStatisticsSkeleton />);

    // The real section's shell titles the frame, so the loaded page does not jump.
    expect(
      screen.getByRole("heading", { name: "Database Statistics" }),
    ).toBeInTheDocument();
    expect(screen.getAllByTestId("db-statistics-skeleton-cell")).toHaveLength(
      dbStatisticsDefinitions.length,
    );
  });
});
