import { dayKey, localInputToIso, toLocalInput } from "@/lib/time";

/**
 * The arithmetic of the calendar, shared by the server, the API and the page.
 * A day is its date ("2026-05-01"); it becomes an instant only together with a zone.
 */

export const EVENT_KINDS = ["maintenance", "release", "duty", "meeting", "other"] as const;
export type EventKind = (typeof EVENT_KINDS)[number];
export const REPEATS = ["none", "daily", "weekdays", "weekly", "biweekly", "monthly", "yearly"] as const;
export type Repeat = (typeof REPEATS)[number];
/** Minutes before the start. */
export const ALERTS = [0, 5, 15, 30, 60, 1440] as const;
export const VIEWS = ["month", "week", "agenda"] as const;
export type View = (typeof VIEWS)[number];
/** What can be switched on and off above the grid. `team` is the tasks of other people. */
export const LAYERS = ["events", "tasks", "team", "reminders"] as const;
export type Layer = (typeof LAYERS)[number];

const DAY_MS = 86_400_000;
const MINUTE_MS = 60_000;
const pad = (n: number) => String(n).padStart(2, "0");

/* ------------------------------------------------------------------ days */

const utc = (day: string) => Date.parse(`${day}T00:00:00Z`);
const fromUtc = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export const isDay = (value: unknown): value is string => typeof value === "string" && /^2\d{3}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(utc(value)) && fromUtc(utc(value)) === value;
export const addDays = (day: string, count: number) => fromUtc(utc(day) + count * DAY_MS);
export const daysBetween = (from: string, to: string) => Math.round((utc(to) - utc(from)) / DAY_MS);
/** Monday is 0. */
export const weekday = (day: string) => (new Date(utc(day)).getUTCDay() + 6) % 7;
export const weekOf = (day: string) => addDays(day, -weekday(day));
export const dayStart = (day: string, timeZone: string) => new Date(localInputToIso(`${day}T00:00`, timeZone)!);

/** The 31st becomes the last day of a shorter month. */
export function addMonths(day: string, count: number): string {
  const [year, month, date] = day.split("-").map(Number) as [number, number, number];
  const last = new Date(Date.UTC(year, month + count, 0)).getUTCDate();
  return fromUtc(Date.UTC(year, month - 1 + count, Math.min(date, last)));
}

/** The days a view shows: from the first, up to and without the last. */
export function daysOf(view: View, day: string): { from: string; to: string } {
  if (view === "agenda") return { from: day, to: addDays(day, 30) };
  if (view === "week") return { from: weekOf(day), to: addDays(weekOf(day), 7) };
  const first = `${day.slice(0, 7)}-01`;
  return { from: weekOf(first), to: addDays(weekOf(addDays(addMonths(first, 1), -1)), 7) };
}

export const stepOf = (view: View, day: string, direction: 1 | -1) => (view === "month" ? addMonths(`${day.slice(0, 7)}-01`, direction) : addDays(day, direction * (view === "week" ? 7 : 30)));

export const minuteOfDay = (value: Date | string, timeZone: string) => {
  const wall = toLocalInput(value, timeZone);
  return Number(wall.slice(11, 13)) * 60 + Number(wall.slice(14, 16));
};

/** Moves an instant on the wall clock: 09:00 stays 09:00 when the clocks change in between. */
export function shift(value: Date | string, timeZone: string, days: number, minutes = 0): string {
  const total = minuteOfDay(value, timeZone) + minutes;
  const day = addDays(dayKey(value, timeZone), days + Math.floor(total / 1440));
  const clock = ((total % 1440) + 1440) % 1440;
  return localInputToIso(`${day}T${pad(Math.floor(clock / 60))}:${pad(clock % 60)}`, timeZone)!;
}

/** A place on the calendar as an instant. Minutes past midnight belong to the next day. */
export const instantOf = (day: string, minute: number, timeZone: string) => shift(dayStart(day, timeZone), timeZone, 0, minute);

/* ---------------------------------------------------------------- series */

export type EventTimes = {
  startsAt: Date | string;
  endsAt: Date | string;
  allDay: boolean;
  /** The zone it was planned in. A weekly 09:00 stays 09:00 there. */
  timezone: string;
  repeat: Repeat;
  repeatUntil: string | null;
  skipped: string[];
};
export type Occurrence = { day: string; start: Date; end: Date };

const STEPS: Record<Exclude<Repeat, "none">, { days?: number; months?: number }> = {
  daily: { days: 1 },
  weekdays: { days: 1 },
  weekly: { days: 7 },
  biweekly: { days: 14 },
  monthly: { months: 1 },
  yearly: { months: 12 },
};

/** Every time an event takes place that has not ended before `from`, in order. Without an end date it goes on, so the reader stops. */
export function* series(event: EventTimes, from: Date): Generator<Occurrence> {
  const { timezone, repeat, allDay, repeatUntil, skipped } = event;
  const [startsAt, endsAt] = [new Date(event.startsAt), new Date(event.endsAt)];
  const wall = toLocalInput(startsAt, timezone);
  const first = wall.slice(0, 10);
  const inTime = ({ start, end }: Occurrence) => end > from || start >= from;
  if (repeat === "none") {
    const only = { day: first, start: startsAt, end: endsAt };
    if (inTime(only)) yield only;
    return;
  }
  const length = endsAt.getTime() - startsAt.getTime();
  const wholeDays = daysBetween(first, dayKey(endsAt, timezone));
  const { days = 0, months = 0 } = STEPS[repeat];
  // Starts a little early instead of counting from the beginning of a series that is years old.
  const behind = daysBetween(first, dayKey(new Date(from.getTime() - length), timezone)) - 1;
  const skip = Math.max(0, Math.floor(behind / (days || months * 31)));
  for (let n = skip; n < skip + 5000; n += 1) {
    const day = days ? addDays(first, n * days) : addMonths(first, n * months);
    if (repeatUntil && day > repeatUntil) return;
    if ((repeat === "weekdays" && weekday(day) > 4) || skipped.includes(day)) continue;
    const start = new Date(localInputToIso(`${day}T${wall.slice(11)}`, timezone)!);
    const next = { day, start, end: allDay ? dayStart(addDays(day, wholeDays), timezone) : new Date(start.getTime() + length) };
    if (inTime(next)) yield next;
  }
}

export function occurrences(event: EventTimes, from: Date, to: Date): Occurrence[] {
  const found: Occurrence[] = [];
  for (const next of series(event, from)) {
    if (next.start >= to) break;
    found.push(next);
  }
  return found;
}

/** A weekly series moved from Monday to Tuesday leaves out the Tuesdays instead of the Mondays. Days of a daily one stay what they are. */
export const movedSkips = ({ skipped, repeat }: Pick<EventTimes, "skipped" | "repeat">, days: number) => (repeat === "daily" || repeat === "weekdays" ? skipped : skipped.map((day) => addDays(day, days)));

/** An all-day event has no hour of its own, and nobody wants to hear about it at midnight. */
const ALL_DAY_CLOCK = "09:00";
export const alertedMoment = (event: EventTimes, { day, start }: Occurrence) => (event.allDay ? new Date(localInputToIso(`${day}T${ALL_DAY_CLOCK}`, event.timezone)!) : start);

/**
 * When to tell people about the next occurrence after `after`. The answer may
 * lie in the past: an event entered five minutes before its start is announced
 * at once. `since` leaves those out, for the one that follows an alert already sent.
 */
export function nextAlert(event: EventTimes & { alertMinutes: number | null }, after: Date, since?: Date): Date | null {
  if (event.alertMinutes === null) return null;
  for (const next of series(event, after)) {
    const moment = alertedMoment(event, next);
    const at = new Date(moment.getTime() - event.alertMinutes * MINUTE_MS);
    if (moment > after && (!since || at > since)) return at;
  }
  return null;
}

/* --------------------------------------------------------------- drawing */

/** Puts bars that last one or more days into rows so that none covers another. */
export function lanes<T extends { first: string; last: string }>(items: T[], from: string, days = 7): { item: T; column: number; span: number; lane: number }[] {
  const taken: boolean[][] = [];
  return items
    .filter((item) => item.last >= from && item.first < addDays(from, days))
    .map((item) => {
      const column = Math.max(0, daysBetween(from, item.first));
      const span = Math.min(days - 1, daysBetween(from, item.last)) - column + 1;
      const cells = Array.from({ length: span }, (_, index) => column + index);
      let lane = 0;
      while (cells.some((cell) => taken[lane]?.[cell])) lane += 1;
      for (const cell of cells) (taken[lane] ??= [])[cell] = true;
      return { item, column, span, lane };
    });
}

/** Stands blocks that overlap in time side by side. `of` is how many share the width. */
export function sideBySide<T extends { from: number; to: number }>(blocks: T[]): (T & { column: number; of: number })[] {
  const placed: (T & { column: number; of: number })[] = [];
  let group: typeof placed = [];
  const close = () => {
    const of = Math.max(...group.map((block) => block.column)) + 1;
    for (const block of group) block.of = of;
    group = [];
  };
  for (const block of [...blocks].sort((a, b) => a.from - b.from || b.to - a.to)) {
    if (group.length > 0 && group.every((other) => other.to <= block.from)) close();
    const busy = group.filter((other) => other.to > block.from).map((other) => other.column);
    let column = 0;
    while (busy.includes(column)) column += 1;
    const next = { ...block, column, of: 1 };
    group.push(next);
    placed.push(next);
  }
  if (group.length > 0) close();
  return placed;
}
