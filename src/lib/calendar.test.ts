import { describe, expect, it } from "vitest";
import { addMonths, daysOf, isDay, lanes, movedSkips, nextAlert, occurrences, shift, sideBySide, type EventTimes } from "@/lib/calendar";

const event = (patch: Partial<EventTimes> = {}): EventTimes => ({ startsAt: "2026-12-24T17:00:00Z", endsAt: "2026-12-24T18:30:00Z", allDay: false, timezone: "Asia/Tashkent", repeat: "none", repeatUntil: null, skipped: [], ...patch });
const days = (of: EventTimes, from: string, to: string) => occurrences(of, new Date(from), new Date(to)).map(({ day }) => day);

describe("calendar days", () => {
  it("knows a real date from a made-up one", () => {
    expect(["2026-02-28", "2026-02-30", "2026-2-1", "0001-01-01", undefined].map(isDay)).toEqual([true, false, false, false, false]);
  });

  it("shows whole weeks around a month and nothing more", () => {
    expect(daysOf("month", "2026-12-27")).toEqual({ from: "2026-11-30", to: "2027-01-04" });
    // February 2027 starts on a Monday and has exactly four weeks.
    expect(daysOf("month", "2027-02-10")).toEqual({ from: "2027-02-01", to: "2027-03-01" });
    expect(daysOf("week", "2026-12-27")).toEqual({ from: "2026-12-21", to: "2026-12-28" });
  });

  it("keeps the end of a month at its end", () => {
    expect([1, 2, 13].map((count) => addMonths("2026-01-31", count))).toEqual(["2026-02-28", "2026-03-31", "2027-02-28"]);
  });

  it("moves on the wall clock, over midnight and over a clock change", () => {
    expect(shift("2026-12-24T18:30:00Z", "Asia/Tashkent", 0, 45)).toBe("2026-12-24T19:15:00.000Z");
    // Berlin leaves summer time on 25 October: 09:00 is 07:00 UTC before and 08:00 after.
    expect(shift("2026-10-24T07:00:00Z", "Europe/Berlin", 1)).toBe("2026-10-25T08:00:00.000Z");
  });
});

describe("repeating events", () => {
  it("finds an event that began before the range and still goes on", () => {
    expect(days(event(), "2026-12-24T18:00:00Z", "2026-12-25T00:00:00Z")).toEqual(["2026-12-24"]);
    expect(days(event(), "2026-12-24T18:30:00Z", "2026-12-25T00:00:00Z")).toEqual([]);
  });

  it("repeats every week, leaves out what was skipped and stops on the last day", () => {
    const weekly = event({ repeat: "weekly", repeatUntil: "2027-01-14", skipped: ["2026-12-31"] });
    expect(days(weekly, "2026-12-01T00:00:00Z", "2027-03-01T00:00:00Z")).toEqual(["2026-12-24", "2027-01-07", "2027-01-14"]);
  });

  it("takes weekends off and reaches a day years ahead", () => {
    expect(days(event({ repeat: "weekdays" }), "2026-12-25T00:00:00Z", "2026-12-29T00:00:00Z")).toEqual(["2026-12-25", "2026-12-28"]);
    expect(days(event({ repeat: "monthly" }), "2036-05-01T00:00:00Z", "2036-06-01T00:00:00Z")).toEqual(["2036-05-24"]);
    expect(days(event({ repeat: "yearly" }), "2036-01-01T00:00:00Z", "2037-01-01T00:00:00Z")).toEqual(["2036-12-24"]);
  });

  it("keeps the hour of its own zone when the clocks change", () => {
    const daily = event({ startsAt: "2026-10-24T07:00:00Z", endsAt: "2026-10-24T08:00:00Z", timezone: "Europe/Berlin", repeat: "daily" });
    expect(occurrences(daily, new Date("2026-10-24T00:00:00Z"), new Date("2026-10-26T00:00:00Z")).map(({ start }) => start.toISOString())).toEqual(["2026-10-24T07:00:00.000Z", "2026-10-25T08:00:00.000Z"]);
  });
});

describe("alerts", () => {
  const at = (of: Parameters<typeof nextAlert>[0], after: string, since?: string) => nextAlert(of, new Date(after), since ? new Date(since) : undefined)?.toISOString() ?? null;

  it("comes the chosen time before the start", () => {
    expect(at({ ...event(), alertMinutes: 15 }, "2026-12-24T10:00:00Z")).toBe("2026-12-24T16:45:00.000Z");
    expect(at({ ...event(), alertMinutes: null }, "2026-12-24T10:00:00Z")).toBeNull();
  });

  it("is late rather than lost when the event is entered shortly before it starts", () => {
    expect(at({ ...event(), alertMinutes: 60 }, "2026-12-24T16:55:00Z")).toBe("2026-12-24T16:00:00.000Z");
    expect(at({ ...event(), alertMinutes: 60 }, "2026-12-24T17:00:00Z")).toBeNull();
  });

  it("goes on to the next occurrence, not back through the ones that were missed", () => {
    const daily = { ...event({ repeat: "daily" }), alertMinutes: 2880 };
    expect(at(daily, "2026-12-24T17:00:00Z", "2026-12-24T17:00:10Z")).toBe("2026-12-25T17:00:00.000Z");
  });

  it("tells about a whole day in the morning, not at midnight", () => {
    const wholeDay = { ...event({ allDay: true, startsAt: "2026-12-23T19:00:00Z", endsAt: "2026-12-24T19:00:00Z" }), alertMinutes: 0 };
    expect(at(wholeDay, "2026-12-23T20:00:00Z")).toBe("2026-12-24T04:00:00.000Z");
  });
});

describe("moving a series", () => {
  it("takes the left out days of a weekly one along, and not those of a daily one", () => {
    expect(movedSkips({ repeat: "weekly", skipped: ["2026-12-28"] }, 1)).toEqual(["2026-12-29"]);
    expect(movedSkips({ repeat: "weekdays", skipped: ["2026-12-28"] }, 1)).toEqual(["2026-12-28"]);
  });
});

describe("drawing", () => {
  it("gives bars rows of their own and cuts them at the edge of the week", () => {
    const bars = [{ first: "2026-12-19", last: "2026-12-22" }, { first: "2026-12-22", last: "2026-12-22" }, { first: "2026-12-23", last: "2027-01-02" }, { first: "2026-12-28", last: "2026-12-28" }];
    expect(lanes(bars, "2026-12-21").map(({ column, span, lane }) => [column, span, lane])).toEqual([[0, 2, 0], [1, 1, 1], [2, 5, 0]]);
  });

  it("stands overlapping blocks side by side and frees the width afterwards", () => {
    const blocks = sideBySide([{ from: 540, to: 660 }, { from: 600, to: 630 }, { from: 630, to: 690 }, { from: 700, to: 760 }]);
    expect(blocks.map(({ column, of }) => [column, of])).toEqual([[0, 2], [1, 2], [1, 2], [0, 1]]);
  });
});
