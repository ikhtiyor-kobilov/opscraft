import { AlarmClock, CalendarDays, CircleCheckBig, Rocket, ShieldCheck, SquareCheck, Users, Wrench, type LucideIcon } from "lucide-react";
import { addDays, dayStart, daysBetween, occurrences, shift, type EventKind, type Layer } from "@/lib/calendar";
import type { CalendarData } from "@/lib/ops/calendar";
import { dayKey, formatInZone } from "@/lib/time";

/** One thing on the calendar, whatever it is a record of. */
export type CalendarItem = {
  key: string;
  /** The record behind it. Every day of a series has the same one. */
  card: string;
  type: "event" | "task" | "reminder";
  id: number;
  layer: Layer;
  title: string;
  start: Date;
  end: Date;
  allDay: boolean;
  /** The days it covers on this person's wall, both included. */
  first: string;
  last: string;
  /** Picks the colour and the icon. */
  look: EventKind | "p1" | "p2" | "p3" | "p4" | "reminder";
  done: boolean;
  /** Of a task, to take "done" back. */
  status: string | null;
  /** Which day of a series this is, in the zone of the series. */
  day: string | null;
  repeats: boolean;
  who: string | null;
};

const HALF_HOUR_MS = 30 * 60_000;

export function calendarItems(data: Pick<CalendarData, "events" | "tasks" | "reminders">, from: string, to: string, timeZone: string, me: number): CalendarItem[] {
  const [start, end] = [dayStart(from, timeZone), dayStart(to, timeZone)];
  /** A deadline or a reminder is a moment; it is drawn as high as its own line of text. */
  const moment = (at: Date) => ({ start: at, end: new Date(at.getTime() + HALF_HOUR_MS), allDay: false, first: dayKey(at, timeZone), last: dayKey(at, timeZone), day: null, repeats: false, status: null });
  const items: CalendarItem[] = [
    ...data.events.flatMap((event) =>
      occurrences(event, start, end).map((next, index) => {
        const first = event.allDay ? next.day : dayKey(next.start, timeZone);
        const last = event.allDay ? addDays(dayKey(next.end, event.timezone), -1) : dayKey(new Date(Math.max(next.start.getTime(), next.end.getTime() - 1)), timeZone);
        return { key: `event-${event.id}-${index}`, card: `event-${event.id}`, type: "event" as const, id: event.id, layer: "events" as const, title: event.title, start: next.start, end: next.end, allDay: event.allDay, first, last, look: event.kind, done: false, status: null, day: next.day, repeats: event.repeat !== "none", who: event.ownerId === me ? null : event.ownerName };
      }),
    ),
    ...data.tasks.map((task) => ({ ...moment(new Date(task.dueAt!)), key: `task-${task.id}`, card: `task-${task.id}`, type: "task" as const, id: task.id, layer: task.assigneeId === null || task.assigneeId === me ? ("tasks" as const) : ("team" as const), title: task.title, look: task.priority as CalendarItem["look"], done: task.status === "done", status: task.status, who: task.assigneeId === me ? null : task.assigneeName })),
    ...data.reminders.map((reminder) => ({ ...moment(new Date(reminder.snoozedUntil ?? reminder.dueAt)), key: `reminder-${reminder.id}`, card: `reminder-${reminder.id}`, type: "reminder" as const, id: reminder.id, layer: "reminders" as const, title: reminder.title, look: "reminder" as const, done: reminder.doneAt !== null, who: null })),
  ];
  return items.sort(inOrder);
}

/** Long bars first, then whole days, then by the clock: this is also the order in which rows are given out. */
export const inOrder = (a: CalendarItem, b: CalendarItem) => a.first.localeCompare(b.first) || daysBetween(b.first, b.last) - daysBetween(a.first, a.last) || Number(b.allDay) - Number(a.allDay) || a.start.getTime() - b.start.getTime();

/** For a list of one day: what lasts all day first, the rest by the clock. */
export const byClock = (a: CalendarItem, b: CalendarItem) => Number(b.allDay) - Number(a.allDay) || a.start.getTime() - b.start.getTime();

/** Where an item will stand once the server has heard of the move. */
export function movedItem(item: CalendarItem, days: number, minutes: number, timeZone: string): CalendarItem {
  const start = new Date(shift(item.start, timeZone, days, minutes));
  const end = new Date(start.getTime() + item.end.getTime() - item.start.getTime());
  if (item.allDay) return { ...item, start, end, first: addDays(item.first, days), last: addDays(item.last, days) };
  return { ...item, start, end, first: dayKey(start, timeZone), last: dayKey(new Date(Math.max(start.getTime(), end.getTime() - 1)), timeZone) };
}

export const isOn = (item: Pick<CalendarItem, "first" | "last">, day: string) => item.first <= day && day <= item.last;
/** Where a press on it leads from another page. */
export const itemHref = (item: CalendarItem) => (item.type === "event" ? `/calendar?date=${item.first}&open=${item.id}` : item.type === "task" ? `/tasks?open=${item.id}` : `/calendar?date=${item.first}`);
/** Drawn as a bar across days instead of as a block between hours. */
export const isBar = (item: CalendarItem) => item.allDay || item.end.getTime() - item.start.getTime() >= 86_400_000;

const ICONS: Record<EventKind, LucideIcon> = { maintenance: Wrench, release: Rocket, duty: ShieldCheck, meeting: Users, other: CalendarDays };

export function KindIcon({ kind, size = 15, className }: { kind: EventKind; size?: number; className?: string }) {
  const Icon = ICONS[kind];
  return <Icon size={size} className={className} aria-hidden />;
}

export function ItemIcon({ item, size = 13, className }: { item: Pick<CalendarItem, "type" | "look" | "done">; size?: number; className?: string }) {
  if (item.type === "event") return <KindIcon kind={item.look as EventKind} size={size} className={className} />;
  const Icon = item.type === "reminder" ? AlarmClock : item.done ? CircleCheckBig : SquareCheck;
  return <Icon size={size} className={className} aria-hidden />;
}

/** "22:00–23:30", or nothing for a whole day. */
export function itemTime(item: CalendarItem, timeZone: string): string {
  if (item.allDay) return "";
  const start = formatInZone(item.start, timeZone, "time");
  return item.type === "event" && item.end > item.start ? `${start}–${formatInZone(item.end, timeZone, "time")}` : start;
}
