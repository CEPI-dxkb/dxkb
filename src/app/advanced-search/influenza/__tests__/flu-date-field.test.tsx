import { useState } from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { FluDateField, pickedDay } from "../influenza-search-sections";

function DateFieldHarness({ initial = "" }: { initial?: string }) {
  const [value, setValue] = useState(initial);
  return <FluDateField id="flu-collected-from" label="Collected From" value={value} onChange={setValue} />;
}

async function openCalendar(initial: string) {
  const user = userEvent.setup();
  render(<DateFieldHarness initial={initial} />);
  await user.click(screen.getByRole("button", { name: "Pick Collected From date" }));
  const popup = await screen.findByRole("dialog");
  // The calendar's code loads on first open (`LazyCalendar`).
  await within(popup).findByRole("grid");
  return { user, popup };
}

describe("FluDateField calendar", () => {
  // The month and year boxes are native selects inside the popover. A click in
  // the popover must not reach the input group's click-to-focus-the-text-box
  // handler (React bubbles portal events through the component tree): moving
  // focus to the text box closes the select's open list the moment it opens.
  it("keeps focus on the month and year selects when they are clicked", async () => {
    const { user, popup } = await openCalendar("2024-05-01");
    const month = within(popup).getByRole("combobox", { name: "Choose the Month" });
    const year = within(popup).getByRole("combobox", { name: "Choose the Year" });

    await user.click(month);
    expect(month).toHaveFocus();
    expect(screen.getByLabelText("Collected From")).not.toHaveFocus();

    await user.click(year);
    expect(year).toHaveFocus();
    expect(screen.getByLabelText("Collected From")).not.toHaveFocus();
  });

  it("shows the chosen month and year and stays open until a day is picked", async () => {
    const { user, popup } = await openCalendar("2024-05-01");

    await user.selectOptions(within(popup).getByRole("combobox", { name: "Choose the Month" }), "7");
    await user.selectOptions(within(popup).getByRole("combobox", { name: "Choose the Year" }), "2021");

    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(within(popup).getByRole("grid", { name: "August 2021" })).toBeInTheDocument();
    // The text box keeps its value until a day is picked.
    expect(screen.getByLabelText("Collected From")).toHaveValue("2024-05-01");

    await user.click(within(popup).getByRole("button", { name: /August 9, 2021/ }));

    expect(screen.getByLabelText("Collected From")).toHaveValue("2021-08-09");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("closes on Escape from the month select", async () => {
    const { user, popup } = await openCalendar("2024-05-01");
    const month = within(popup).getByRole("combobox", { name: "Choose the Month" });

    await user.click(month);
    await user.keyboard("{Escape}");

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Collected From")).toHaveValue("2024-05-01");
  });
});

describe("the calendar's selected day", () => {
  it("is the day a complete date names, in its own year", () => {
    const day = pickedDay("2024-06-15");

    expect([day?.getFullYear(), day?.getMonth(), day?.getDate()]).toEqual([2024, 5, 15]);
  });

  it("keeps a year below 100, which `new Date(50, 5, 15)` would read as 1950", () => {
    const day = pickedDay("0050-06-15");

    expect([day?.getFullYear(), day?.getMonth(), day?.getDate()]).toEqual([50, 5, 15]);
  });

  it.each(["2024", "2024-06", "2024-02-30", "2024-6-15", ""])("is none for %j, which names no one day", (value) => {
    expect(pickedDay(value)).toBeUndefined();
  });

  it("selects the day in the open calendar for a date it can show", async () => {
    const { popup } = await openCalendar("2024-06-15");

    expect(within(popup).getByRole("grid", { name: "June 2024" })).toBeInTheDocument();
    expect(within(popup).getByRole("gridcell", { selected: true })).toHaveTextContent("15");
  });

  it("does not open the calendar on 1950 for the year 50, which it cannot show", async () => {
    const { popup } = await openCalendar("0050-06-15");

    expect(within(popup).queryByRole("grid", { name: "June 1950" })).not.toBeInTheDocument();
    expect(within(popup).queryByRole("gridcell", { selected: true })).not.toBeInTheDocument();
  });
});
