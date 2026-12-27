import { addDays, isDay, weekday } from "@/lib/calendar";
import { dayKey, localInputToIso } from "@/lib/time";

/**
 * Reads one typed line: "Sertifikatni yangilash ertaga 15:00 p1". The time and
 * the priority are taken out in Uzbek, English or Russian, the rest is the title.
 *
 * Addresses, ports and versions are everyday words here, so a time or a date
 * only counts when it stands alone: "10.0.0.1:22" and "v1.26.12" stay as they are.
 */
export type Quick = { title: string; when: { start: string; end: string | null } | null; priority: "p1" | "p2" | "p3" | "p4" | null };

const alone = (source: string) => new RegExp(`(?<![\\p{L}\\d.:/_@#+-])(?:${source})(?![\\p{L}\\d:/_-]|\\.\\d)`, "iu");

const CLOCK = "([01]?\\d|2[0-3]):([0-5]\\d)";
const TIME = alone(`(?:soat |at |в |на )?${CLOCK}(?: ?[-–] ?${CLOCK})?(?: ?(?:da|ga))?`);
const PRIORITY = alone("(?:!p?|p)([1-4])");
const UNITS: [RegExp, "minutes" | "hours" | "days"][] = [
  [alone("\\+(\\d{1,4}) ?(?:m|min|daq|м|мин)|(\\d{1,4}) ?(?:daqiqa|minut)dan keyin|in (\\d{1,4}) ?(?:m|min|mins|minutes?)|через (\\d{1,4}) ?(?:м|мин|минуты?|минут)"), "minutes"],
  [alone("\\+(\\d{1,3}) ?(?:h|soat|ч)|(\\d{1,3}) ?soatdan keyin|in (\\d{1,3}) ?(?:h|hours?)|через (\\d{1,3}) ?(?:ч|часа?|часов)"), "hours"],
  [alone("\\+(\\d{1,3}) ?(?:d|kun|д)|(\\d{1,3}) ?kundan keyin|in (\\d{1,3}) ?(?:d|days?)|через (\\d{1,3}) ?(?:д|день|дня|дней)"), "days"],
];
const DAY_WORDS: [RegExp, number][] = [
  [alone("day after tomorrow|indinga|послезавтра"), 2],
  [alone("tomorrow|ertaga|завтра"), 1],
  [alone("today|bugun|сегодня"), 0],
];
/** From Monday on. */
const WEEKDAYS = [
  "dushanba|monday|понедельник",
  "seshanba|tuesday|вторник",
  "chorshanba|wednesday|сред[ау]",
  "payshanba|thursday|четверг",
  "juma|friday|пятниц[ау]",
  "shanba|saturday|суббот[ау]",
  "yakshanba|sunday|воскресенье",
].map((names) => alone(`(?:on |в |во )?(?:${names})(?: kuni)?`));
const DATE = alone("(\\d{2})\\.(\\d{2})(?:\\.(\\d{4}))?|(\\d{4}-\\d{2}-\\d{2})");

/** Cuts the first match out of the line. */
type Take = (pattern: RegExp, accept?: (match: RegExpExecArray) => boolean) => RegExpExecArray | null;
type Options = { now: Date; timeZone: string; /** For a day without an hour. */ clock: string; /** What the person has said is not a time or a priority after all. */ ignore?: readonly ("when" | "priority")[] };

export function parseQuick(text: string, { now, timeZone, clock, ignore = [] }: Options): Quick {
  let rest = text;
  const take: Take = (pattern, accept) => {
    const match = pattern.exec(rest);
    if (!match || (accept && !accept(match))) return null;
    rest = `${rest.slice(0, match.index)} ${rest.slice(match.index + match[0].length)}`;
    return match;
  };
  const when = ignore.includes("when") ? null : readWhen(take, now, timeZone, clock);
  const priority = ignore.includes("priority") ? null : take(PRIORITY);
  return { title: rest.replace(/\s+/g, " ").trim(), when, priority: priority ? (`p${priority[1]}` as Quick["priority"]) : null };
}

function readWhen(take: Take, now: Date, timeZone: string, clock: string): Quick["when"] {
  const today = dayKey(now, timeZone);
  let day: string | null = null;
  for (const [pattern, unit] of UNITS) {
    const match = take(pattern);
    if (!match) continue;
    const count = Number(match.slice(1).find(Boolean));
    if (unit !== "days") return { start: new Date(Math.floor(now.getTime() / 60_000 + count * (unit === "hours" ? 60 : 1)) * 60_000).toISOString(), end: null };
    day = addDays(today, count);
    break;
  }
  const time = take(TIME);
  const date = day ? null : take(DATE, (match) => dateOf(match, today) !== null);
  day ??= date ? dateOf(date, today) : readDayWord(take, today);
  if (!day && !time) return null;

  const at = (on: string, value: string) => localInputToIso(`${on}T${value.padStart(5, "0")}`, timeZone)!;
  const passed = (iso: string) => Date.parse(iso) <= now.getTime();
  if (!time) {
    const start = at(day!, clock);
    // "Today" said in the evening means before the day is over.
    return { start: day === today && passed(start) ? at(today, "23:59") : start, end: null };
  }
  const from = `${time[1]}:${time[2]}`;
  // An hour that is over today means tomorrow.
  day ??= passed(at(today, from)) ? addDays(today, 1) : today;
  const start = at(day, from);
  if (!time[3]) return { start, end: null };
  const end = at(day, `${time[3]}:${time[4]}`);
  return { start, end: end > start ? end : at(addDays(day, 1), `${time[3]}:${time[4]}`) };
}

/** The date in a match, or null for one that does not exist: "31.02" stays in the title. */
function dateOf([, date, month, year, iso]: RegExpExecArray, today: string): string | null {
  if (iso) return isDay(iso) ? iso : null;
  const inYear = (value: string) => `${value}-${month}-${date}`;
  const found = inYear(year ?? today.slice(0, 4));
  if (!isDay(found)) return null;
  // Without a year the date is the next one to come.
  return !year && found < today ? inYear(String(Number(today.slice(0, 4)) + 1)) : found;
}

function readDayWord(take: Take, today: string): string | null {
  for (const [pattern, ahead] of DAY_WORDS) if (take(pattern)) return addDays(today, ahead);
  for (const [index, pattern] of WEEKDAYS.entries()) {
    // Friday said on a Friday is the next one.
    if (take(pattern)) return addDays(today, ((index - weekday(today) + 6) % 7) + 1);
  }
  return null;
}
