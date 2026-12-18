import { CircleHelp } from "lucide-react";
import { jobStatusDisplay } from "../constants";
import { jobStatuses } from "../status-groups";

describe("jobStatusDisplay", () => {
  it.each(jobStatuses)("gives %s an icon and a label of its own", (status) => {
    const display = jobStatusDisplay(status);

    expect(display.icon).not.toBe(CircleHelp);
    expect(display.label).not.toBe("");
  });

  it("words the label the way the list shows it", () => {
    expect(jobStatusDisplay("in-progress").label).toBe("Running");
    expect(jobStatusDisplay("init").label).toBe("Queued");
    expect(jobStatusDisplay("pending").label).toBe("Pending");
  });

  it.each(["mystery", "toString", "constructor", ""])(
    "shows the unknown status %j as it is, with the help icon",
    (status) => {
      expect(jobStatusDisplay(status)).toEqual({
        icon: CircleHelp,
        className: "",
        label: status,
      });
    },
  );
});
