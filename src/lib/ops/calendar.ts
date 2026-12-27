import { and, eq, gt, gte, inArray, lt, lte, ne, or, sql } from "drizzle-orm";
import type { z } from "zod";
import { db } from "@/db";
import { events, reminders, users, type CalendarEvent } from "@/db/schema";
import { HttpError } from "@/lib/api";
import { addDays, alertedMoment, dayStart, daysBetween, movedSkips, nextAlert, occurrences, series, type EventTimes, type Occurrence } from "@/lib/calendar";
import { audit } from "@/lib/audit";
import { baseUrl } from "@/lib/base-url";
import { visibleTo } from "@/lib/knowledge/access";
import { createLogger } from "@/lib/logger";
import { notifyUsers } from "@/lib/notifications";
import { listTasks } from "@/lib/ops/queries";
import type { eventSchema } from "@/lib/ops/validation";
import { ringsAt } from "@/lib/queries";
import type { SectionKey } from "@/lib/sections";
import { getSettings, sectionsFor } from "@/lib/settings";
import { eventMessage, sayIn, sendTelegramMessage, wantsTelegram } from "@/lib/telegram";
import { dayKey, formatInZone } from "@/lib/time";

const log = createLogger("calendar");

/* --------------------------------------------------------------- reading */

/** Events this person may see that take place between two instants. The days of a series are worked out by the reader. */
export async function listEvents(userId: number, from: Date, to: Date): Promise<CalendarEvent[]> {
  const rows = await db
    .select()
    .from(events)
    .where(and(visibleTo(events, userId), lt(events.startsAt, to), or(ne(events.repeat, "none"), gt(events.endsAt, from), gte(events.startsAt, from))))
    .orderBy(events.startsAt, events.id);
  return rows.filter((event) => occurrences(event, from, to).length > 0);
}

export async function getEvent(id: number): Promise<CalendarEvent | null> {
  const [event] = await db.select().from(events).where(eq(events.id, id)).limit(1);
  return event ?? null;
}

/** Enough for any month a person can still read; the rest of a flood stays on its own page. */
const MOST = 500;

async function listRinging(userId: number, from: Date, to: Date) {
  return db
    .select({ id: reminders.id, title: reminders.title, notes: reminders.notes, dueAt: reminders.dueAt, snoozedUntil: reminders.snoozedUntil, doneAt: reminders.doneAt })
    .from(reminders)
    .where(and(eq(reminders.userId, userId), gte(ringsAt, from), lt(ringsAt, to)))
    .orderBy(ringsAt)
    .limit(MOST);
}

/** Everything with a date between two instants, from the sections this person may open. */
export async function getCalendar(userId: number, open: ReadonlySet<SectionKey>, from: Date, to: Date) {
  const [planned, tasks, unplanned, ringing] = await Promise.all([
    open.has("calendar") ? listEvents(userId, from, to) : [],
    open.has("tasks") ? listTasks({ due: [from, to] }, { size: MOST }).then((list) => list.rows) : [],
    open.has("tasks") ? listTasks({ unplannedFor: userId }, { size: 30 }).then((list) => list.rows) : [],
    open.has("reminders") ? listRinging(userId, from, to) : [],
  ]);
  return { events: planned, tasks, unplanned, reminders: ringing };
}
export type CalendarData = Awaited<ReturnType<typeof getCalendar>>;

/* --------------------------------------------------------------- writing */

const YEAR_DAYS = 366;

/** Puts whole days on midnight, checks the times against each other and works out when to tell people. */
function settle<T extends EventTimes & { alertMinutes: number | null }>(event: T) {
  let [startsAt, endsAt] = [new Date(event.startsAt), new Date(event.endsAt)];
  if (endsAt < startsAt) throw new HttpError("The event ends before it starts", 422);
  if (event.allDay) {
    const first = dayKey(startsAt, event.timezone);
    // The end is exclusive: midnight belongs to the day before it.
    const last = dayKey(new Date(Math.max(startsAt.getTime(), endsAt.getTime() - 1)), event.timezone);
    [startsAt, endsAt] = [dayStart(first, event.timezone), dayStart(addDays(last, 1), event.timezone)];
  }
  if (daysBetween(dayKey(startsAt, "UTC"), dayKey(endsAt, "UTC")) > YEAR_DAYS) throw new HttpError("An event can last one year at most", 422);
  const settled = { ...event, startsAt, endsAt, repeatUntil: event.repeat === "none" ? null : event.repeatUntil };
  if (settled.repeatUntil && settled.repeatUntil < dayKey(startsAt, event.timezone)) throw new HttpError("The series ends before it starts", 422);
  return { ...settled, nextAlertAt: nextAlert(settled, new Date()) };
}

type Actor = { id: number; name: string; timezone: string };
type Input = z.output<typeof eventSchema>;

export async function createEvent(actor: Actor, input: Input): Promise<CalendarEvent> {
  const values = settle({ ...input, repeatUntil: input.repeatUntil ?? null, timezone: actor.timezone, skipped: [] });
  const [event] = await db
    .insert(events)
    .values({ ...values, attendees: input.visibility === "team" ? input.attendees : [], ownerId: actor.id, ownerName: actor.name })
    .returning();
  // What a person plans for themselves is nobody else's business, the audit log included.
  if (event!.visibility === "team") await audit(actor, "created", "event", event!.id, `created event “${event!.title}”`);
  return event!;
}

const TIMES = ["startsAt", "endsAt", "allDay", "repeat", "repeatUntil", "alertMinutes"] as const;

export async function updateEvent(current: CalendarEvent, actor: Actor, { skip, ...sent }: Partial<Input> & { skip?: string }): Promise<CalendarEvent> {
  const input = Object.fromEntries(Object.entries(sent).filter(([, value]) => value !== undefined)) as Partial<Input>;
  const days = input.startsAt ? daysBetween(dayKey(current.startsAt, current.timezone), dayKey(input.startsAt, current.timezone)) : 0;
  const kept = movedSkips(current, days);
  const skipped = skip ? [...new Set([...kept, skip])] : kept;
  // A new title must not announce the same event a second time, so the alert is worked out again only when the time has changed.
  const retimed = skip !== undefined || TIMES.some((key) => input[key] !== undefined);
  const { startsAt, endsAt, repeatUntil, nextAlertAt } = retimed ? settle({ ...current, ...input, repeatUntil: input.repeatUntil === undefined ? current.repeatUntil : input.repeatUntil, skipped }) : current;
  const [event] = await db
    .update(events)
    .set({
      ...input,
      ...(retimed ? { startsAt, endsAt, repeatUntil, nextAlertAt } : {}),
      ...(days ? { skipped } : {}),
      // Added in the database, so two people who leave out two days do not undo each other.
      ...(skip ? { skipped: sql`(select array_agg(distinct day) from unnest(array_append(${events.skipped}, ${skip}::text)) as day)` } : {}),
      ...(input.visibility === "private" ? { attendees: [] } : {}),
      updatedAt: new Date(),
    })
    .where(eq(events.id, current.id))
    .returning();
  if (!event) throw new HttpError("Event not found", 404);
  if (event.visibility === "team") await audit(actor, "updated", "event", event.id, `updated event “${event.title}”`);
  return event;
}

/* ---------------------------------------------------------------- alerts */

/** Tells the owner and everybody invited, each in their own language and time zone. */
async function announce(event: CalendarEvent, next: Occurrence) {
  const ids = [event.ownerId, ...event.attendees].filter((id): id is number => id !== null);
  if (ids.length === 0) return;
  const people = await db.select().from(users).where(and(inArray(users.id, ids), eq(users.active, true)));
  const { telegram } = await getSettings();
  const path = `/calendar?date=${next.day}&open=${event.id}`;
  for (const person of people) {
    if (!(await sectionsFor(person.role)).has("calendar")) continue;
    const time = event.allDay ? formatInZone(dayStart(next.day, "UTC"), "UTC", "date") : formatInZone(next.start, person.timezone);
    await notifyUsers([person.id], (t) => ({ kind: "reminder", title: event.title, body: t("tg.eventAt", { time }), href: path, icon: "calendar" }));
    if (!telegram.botToken || !telegram.alertOnReminders || !(await wantsTelegram(person, "calendar"))) continue;
    const sent = await sendTelegramMessage(person.telegramChatId!, eventMessage(sayIn(person.locale), { title: event.title, time, notes: event.notes, url: `${baseUrl()}${path}` }));
    if (!sent.ok) log.warn("event alert not delivered to telegram", { eventId: event.id, error: sent.error });
  }
}

/** One alert per occurrence. Writing the time of the next one is the claim, so two sweeps at a time never tell twice. */
export async function sweepEventAlerts() {
  const now = new Date();
  const due = await db.select().from(events).where(lte(events.nextAlertAt, now)).limit(50);
  for (const event of due) {
    const at = event.nextAlertAt!;
    const moment = new Date(at.getTime() + (event.alertMinutes ?? 0) * 60_000);
    const nextAlertAt = nextAlert(event, moment > now ? moment : now, now);
    const claimed = await db.update(events).set({ nextAlertAt }).where(and(eq(events.id, event.id), eq(events.nextAlertAt, at))).returning({ id: events.id });
    if (claimed.length === 0) continue;
    for (const next of series(event, new Date(moment.getTime() - 86_400_000))) {
      if (alertedMoment(event, next).getTime() < moment.getTime()) continue;
      await announce(event, next);
      break;
    }
  }
  return due.length;
}
