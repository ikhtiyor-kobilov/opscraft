import type { Metadata } from "next";
import { Calendar } from "@/components/calendar";
import { requireSection } from "@/lib/auth";
import { VIEWS, dayStart, daysOf, isDay, series } from "@/lib/calendar";
import { getI18n } from "@/lib/i18n";
import { canControl, canSee } from "@/lib/knowledge/access";
import { getCalendar, getEvent } from "@/lib/ops/calendar";
import { listMemberOptions } from "@/lib/ops/queries";
import { sectionsFor } from "@/lib/settings";
import { dayKey } from "@/lib/time";
import { isId } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("nav.calendar") };
}

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ view?: string; date?: string; open?: string }> }) {
  const [params, user] = await Promise.all([searchParams, requireSection("calendar")]);
  const view = VIEWS.find((value) => value === params.view) ?? user.preferences.calendar.view;
  const openId = isId(Number(params.open)) ? Number(params.open) : null;
  const found = openId ? await getEvent(openId) : null;
  const event = found && canSee(found, user) ? found : null;
  const asked = isDay(params.date) ? params.date : null;
  // A link to a series means the day it names, or the next one that comes.
  const next = event ? (series(event, asked ? dayStart(asked, event.timezone) : new Date()).next().value ?? { day: null, start: event.startsAt, end: event.endsAt }) : null;
  const date = asked ?? dayKey(next?.start ?? new Date(), user.timezone);
  const { from, to } = daysOf(view, date);
  const [data, people] = await Promise.all([getCalendar(user.id, await sectionsFor(user.role), dayStart(from, user.timezone), dayStart(to, user.timezone)), listMemberOptions()]);

  return (
    <Calendar
      key={openId ?? 0}
      data={data}
      view={view}
      date={date}
      linked={event && next ? { type: "event", id: event.id, ...next } : null}
      linkedEvent={event}
      me={user.id}
      controlled={[...data.events, ...(event ? [event] : [])].filter((record) => canControl(record, user)).map((record) => record.id)}
      people={people}
      saved={user.preferences.calendar}
    />
  );
}
