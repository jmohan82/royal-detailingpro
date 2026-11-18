export const DEFAULT_TIMEZONE = "Asia/Kolkata";

export function isValidTimezone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return true;
  } catch {
    return false;
  }
}

function zonedParts(ms: number, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(ms);
  const value = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value);
  return {
    year: value("year"),
    month: value("month"),
    day: value("day"),
    hour: value("hour"),
    minute: value("minute"),
    second: value("second"),
  };
}

/** The calendar date ("YYYY-MM-DD") it is, right now or at `ms`, in the given timezone. */
export function isoDateInTimezone(ms: number, timeZone: string): string {
  const { year, month, day } = zonedParts(ms, timeZone);
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** How far ahead of UTC the timezone is at the given instant, in ms (DST-aware). */
function offsetMs(ms: number, timeZone: string): number {
  const { year, month, day, hour, minute, second } = zonedParts(ms, timeZone);
  return Date.UTC(year, month - 1, day, hour, minute, second) - Math.floor(ms / 1000) * 1000;
}

function zonedTimeToMs(isoDate: string, hours: number, minutes: number, seconds: number, millis: number, timeZone: string): number {
  const [year, month, day] = isoDate.split("-").map(Number);
  const guess = Date.UTC(year, month - 1, day, hours, minutes, seconds, millis);
  // Two passes settle the offset when the guess lands on the other side of a DST change.
  const first = guess - offsetMs(guess, timeZone);
  return guess - offsetMs(first, timeZone);
}

export function startOfDayMs(isoDate: string, timeZone: string): number {
  return zonedTimeToMs(isoDate, 0, 0, 0, 0, timeZone);
}

export function endOfDayMs(isoDate: string, timeZone: string): number {
  return zonedTimeToMs(isoDate, 23, 59, 59, 999, timeZone);
}
