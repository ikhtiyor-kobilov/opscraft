import { apiError, json, readBody, withAuth, withPermission } from "@/lib/api";
import { addDays, dayStart, daysBetween, isDay, occurrences } from "@/lib/calendar";
import { createEvent, listEvents } from "@/lib/ops/calendar";
import { eventSchema } from "@/lib/ops/validation";
import { dayKey } from "@/lib/time";

export const dynamic = "force-dynamic";

const LONGEST_DAYS = 400;

/** `?from=2026-05-01&to=2026-05-31`, both days included. A series comes once, with every time it takes place in between. */
export const GET = withAuth(async ({ user, request }) => {
  const params = new URL(request.url).searchParams;
  const from = params.get("from") ?? dayKey(new Date(), user.timezone);
  if (!isDay(from)) return apiError("from: Not a date", 422);
  const to = params.get("to") ?? addDays(from, 30);
  if (!isDay(to)) return apiError("to: Not a date", 422);
  if (to < from || daysBetween(from, to) > LONGEST_DAYS) return apiError(`Ask for 1 to ${LONGEST_DAYS} days at a time`, 422);
  const [start, end] = [dayStart(from, user.timezone), dayStart(addDays(to, 1), user.timezone)];
  const events = await listEvents(user.id, start, end);
  return json({ events: events.map((event) => ({ ...event, occurrences: occurrences(event, start, end) })), from, to });
});

export const POST = withPermission("event:manage", async ({ user, request }) => json({ event: await createEvent(user, await readBody(request, eventSchema)) }, 201));
