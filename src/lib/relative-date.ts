// Hoisted: building an Intl object per call costs far more than formatting.
const relativeTimeFormat = new Intl.RelativeTimeFormat("en", {
  numeric: "auto",
});

const minute = 60;
const hour = 60 * minute;
const day = 24 * hour;
const week = 7 * day;
const month = 30 * day;
const year = 365 * day;

interface RelativeUnit {
  unit: Intl.RelativeTimeFormatUnit;
  /** The unit's length in seconds. */
  seconds: number;
  /** An age under this many seconds is counted in this unit. */
  below: number;
  /**
   * How many of this unit read as one of the next: a count that rounds up to it is said in the
   * next unit ("1 hour ago", not "60 minutes ago"). Weeks never reach it: 30 days is 4.3 weeks.
   */
  carry: number;
}

const relativeUnits: readonly RelativeUnit[] = [
  { unit: "minute", seconds: minute, below: hour, carry: 60 },
  { unit: "hour", seconds: hour, below: day, carry: 24 },
  { unit: "day", seconds: day, below: week, carry: 7 },
  { unit: "week", seconds: week, below: month, carry: Infinity },
  { unit: "month", seconds: month, below: year, carry: 12 },
  { unit: "year", seconds: year, below: Infinity, carry: Infinity },
];

/**
 * How long before `now` a time was, as a person says it: "Just now", "45 minutes ago",
 * "Yesterday", "2 weeks ago", "Last month". Months are 30 days and years 365. A count that rounds
 * up to a whole next unit is said in that unit: 59.6 minutes reads "1 hour ago", 350 days "Last
 * year". A time after `now` reads "Just now". Both are epoch milliseconds; `now` is the caller's
 * (a list's fetch time), never read here, so a render stays pure.
 */
export function formatRelativeDate(timestamp: number, now: number): string {
  const seconds = Math.max(0, (now - timestamp) / 1000);
  if (seconds < minute) return "Just now";
  const index = relativeUnits.findIndex(({ below }) => seconds < below);
  const { unit, seconds: unitSeconds, carry } = relativeUnits[index];
  const count = Math.round(seconds / unitSeconds);
  const [value, spoken] =
    count >= carry ? [1, relativeUnits[index + 1].unit] : [count, unit];
  const text = relativeTimeFormat.format(-value, spoken);
  return text.charAt(0).toUpperCase() + text.slice(1);
}
