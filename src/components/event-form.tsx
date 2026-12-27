"use client";

import { useState } from "react";
import { CalendarX2 } from "lucide-react";
import { KindIcon } from "@/components/calendar-items";
import { ActionButton, CheckField, DateTimeInput, Field, SheetForm, useAction } from "@/components/form";
import { useI18n } from "@/components/i18n-provider";
import { MarkdownEditor } from "@/components/markdown-editor";
import { Avatar } from "@/components/ui";
import type { CalendarEvent } from "@/db/schema";
import { ALERTS, EVENT_KINDS, REPEATS, addDays, dayStart, daysBetween, isDay, type EventKind, type Repeat } from "@/lib/calendar";
import { changedFields } from "@/lib/client";
import type { Visibility } from "@/lib/knowledge/options";
import { calloutLabels, renderMarkdown } from "@/lib/markdown";
import { dayKey, formatDay, formatInZone } from "@/lib/time";
import { cn } from "@/lib/utils";

export type Person = { id: number; name: string; accent: string };
export type Slot = { startsAt: string; endsAt: string; allDay: boolean };

const iso = (value: Date | string) => new Date(value).toISOString();

/** "15 daqiqa oldin". */
export function useAlertName() {
  const { t } = useI18n();
  return (minutes: number | null) => {
    if (minutes === null) return t("ev.alert.none");
    if (minutes === 0) return t("ev.alert.start");
    if (minutes % 1440 === 0) return t("ev.alert.days", { count: minutes / 1440 });
    return minutes % 60 === 0 ? t("ev.alert.hours", { count: minutes / 60 }) : t("ev.alert.minutes", { count: minutes });
  };
}

export function EventForm({ event, slot, day, people, mayDelete, onDone }: { event: CalendarEvent | null; /** The place on the calendar that was pressed. */ slot: Slot; /** The day of a series it was opened from. */ day: string | null; people: Person[]; mayDelete: boolean; onDone: () => void }) {
  const { t, locale, timeZone } = useI18n();
  const { run, pending, error } = useAction();
  const alertName = useAlertName();
  // Whole days are days where the event was planned, not where it is read.
  const zone = event?.timezone ?? timeZone;
  const [form, setForm] = useState({
    title: event?.title ?? "",
    notes: event?.notes ?? "",
    kind: event?.kind ?? ("maintenance" as EventKind),
    startsAt: iso(event?.startsAt ?? slot.startsAt),
    endsAt: iso(event?.endsAt ?? slot.endsAt),
    allDay: event?.allDay ?? slot.allDay,
    repeat: event?.repeat ?? ("none" as Repeat),
    repeatUntil: event?.repeatUntil ?? null,
    alertMinutes: event ? event.alertMinutes : 15,
    attendees: event?.attendees ?? ([] as number[]),
    visibility: event?.visibility ?? ("private" as Visibility),
  });
  const [opened] = useState(form);
  const set = (patch: Partial<typeof form>) => setForm((current) => ({ ...current, ...patch }));

  const firstDay = dayKey(form.startsAt, zone);
  const lastDay = dayKey(new Date(Math.max(Date.parse(form.startsAt), Date.parse(form.endsAt) - 1)), zone);
  const wholeDays = (first: string, last: string) => ({ allDay: true, startsAt: dayStart(first, zone).toISOString(), endsAt: dayStart(addDays(last < first ? first : last, 1), zone).toISOString() });
  /** Moving the start keeps the length: people think of "an hour", not of an end. */
  const moveStart = (startsAt: string | null) => {
    if (startsAt) set({ startsAt, endsAt: new Date(Date.parse(form.endsAt) + Date.parse(startsAt) - Date.parse(form.startsAt)).toISOString() });
  };
  const alerts = [null, ...ALERTS, ...(form.alertMinutes !== null && !(ALERTS as readonly number[]).includes(form.alertMinutes) ? [form.alertMinutes] : [])];

  return (
    <SheetForm
      pending={pending}
      error={error}
      submit={t(event ? "common.save" : "ev.create")}
      onSubmit={() => {
        const body = event ? changedFields(form, opened) : form;
        if (Object.keys(body).length === 0) return onDone();
        void run(event ? `/api/calendar/${event.id}` : "/api/calendar", { method: event ? "PATCH" : "POST", body }, { toast: t(event ? "common.saved" : "cal.created"), then: onDone });
      }}
      extra={
        event && mayDelete ? (
          <ActionButton url={`/api/calendar/${event.id}`} method="DELETE" confirm={t(event.repeat === "none" ? "common.deleteAsk" : "ev.deleteSeriesAsk")} toast={t("common.deleted")} then={onDone}>
            {t("common.delete")}
          </ActionButton>
        ) : null
      }
    >
      {event && event.repeat !== "none" ? (
        <div className="notice flex flex-wrap items-center gap-3">
          <p className="mr-auto basis-56">{t("ev.seriesHint")}</p>
          {day ? (
            <ActionButton url={`/api/calendar/${event.id}`} method="PATCH" body={{ skip: day }} toast={t("ev.skipped")} then={onDone}>
              <CalendarX2 size={14} /> {t("ev.skip", { day: formatDay(day, locale, false) })}
            </ActionButton>
          ) : null}
        </div>
      ) : null}
      <Field label={t("ev.title")}>
        <input autoFocus={!event} required minLength={3} maxLength={200} className="input" placeholder={t("ev.titleHint")} value={form.title} onChange={(change) => set({ title: change.target.value })} />
      </Field>
      <fieldset>
        <legend className="label mb-1.5">{t("ev.kind")}</legend>
        <div className="flex flex-wrap gap-1.5">
          {EVENT_KINDS.map((kind) => (
            <label key={kind} data-look={kind} className={cn("pick", form.kind === kind && "is-on")}>
              <input type="radio" name="kind" className="sr-only" checked={form.kind === kind} onChange={() => set({ kind })} />
              <KindIcon kind={kind} /> {t(`ev.kind.${kind}`)}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        {form.allDay ? (
          <>
            <Field label={t("ev.firstDay")}>
              <input type="date" required className="input" value={firstDay} onChange={(change) => isDay(change.target.value) && set(wholeDays(change.target.value, addDays(change.target.value, daysBetween(firstDay, lastDay))))} />
            </Field>
            <Field label={t("ev.lastDay")}>
              <input type="date" required min={firstDay} className="input" value={lastDay} onChange={(change) => isDay(change.target.value) && set(wholeDays(firstDay, change.target.value))} />
            </Field>
          </>
        ) : (
          <>
            <Field label={t("ev.start")}>
              <DateTimeInput required value={form.startsAt} onChange={moveStart} />
            </Field>
            <Field label={t("ev.end")}>
              <DateTimeInput required value={form.endsAt} onChange={(endsAt) => endsAt && set({ endsAt })} />
            </Field>
          </>
        )}
      </div>
      <CheckField
        label={t("ev.allDay")}
        checked={form.allDay}
        onChange={(on) => set(on ? wholeDays(firstDay, lastDay) : { allDay: false, startsAt: new Date(dayStart(firstDay, zone).getTime() + 9 * 3_600_000).toISOString(), endsAt: new Date(dayStart(lastDay, zone).getTime() + 10 * 3_600_000).toISOString() })}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("ev.alert")} hint={form.allDay && form.alertMinutes !== null ? t("ev.alertAllDay") : undefined}>
          <select className="input" value={form.alertMinutes ?? ""} onChange={(change) => set({ alertMinutes: change.target.value === "" ? null : Number(change.target.value) })}>
            {alerts.map((minutes) => (
              <option key={minutes} value={minutes ?? ""}>
                {alertName(minutes)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t("ev.repeat")}>
          <select className="input" value={form.repeat} onChange={(change) => set({ repeat: change.target.value as Repeat })}>
            {REPEATS.map((repeat) => (
              <option key={repeat} value={repeat}>
                {t(`ev.repeat.${repeat}`)}
              </option>
            ))}
          </select>
        </Field>
        {form.repeat !== "none" ? (
          <Field label={t("ev.until")} hint={t("ev.untilHint")} className="sm:col-start-2">
            <input type="date" min={firstDay} className="input" value={form.repeatUntil ?? ""} onChange={(change) => set({ repeatUntil: change.target.value || null })} />
          </Field>
        ) : null}
      </div>
      <CheckField label={t("vis.shared")} hint={t("vis.sharedHint")} checked={form.visibility === "team"} disabled={event !== null && !mayDelete} onChange={(on) => set({ visibility: on ? "team" : "private" })} />
      {form.visibility === "team" && people.length > 0 ? (
        <fieldset>
          <legend className="label mb-1.5">{t("ev.people")}</legend>
          <div className="flex flex-wrap gap-1.5">
            {people.map((person) => {
              const on = form.attendees.includes(person.id);
              return (
                <label key={person.id} className={cn("pick", on && "is-on")}>
                  <input type="checkbox" className="sr-only!" checked={on} onChange={() => set({ attendees: on ? form.attendees.filter((id) => id !== person.id) : [...form.attendees, person.id] })} />
                  <Avatar name={person.name} accent={person.accent} size={20} /> {person.name}
                </label>
              );
            })}
          </div>
          <p className="mt-1.5 text-[13px] text-muted">{t("ev.peopleHint")}</p>
        </fieldset>
      ) : null}
      <div>
        <p className="label mb-1">{t("ev.notes")}</p>
        <MarkdownEditor value={form.notes} onChange={(notes) => set({ notes })} label={t("ev.notes")} minHeight={120} maxLength={10_000} />
      </div>
    </SheetForm>
  );
}

/** For somebody who may look but not change. */
export function EventCard({ event, start, end }: { event: CalendarEvent; start: Date; end: Date }) {
  const { t, locale, timeZone } = useI18n();
  const alertName = useAlertName();
  return (
    <div className="space-y-3 p-5 text-[14px]">
      <p className="text-[18px] font-semibold">{event.title}</p>
      <p data-look={event.kind} className="pick is-on w-fit cursor-default!">
        <KindIcon kind={event.kind} /> {t(`ev.kind.${event.kind}`)}
      </p>
      <p>
        {formatDay(event.allDay ? dayKey(start, event.timezone) : dayKey(start, timeZone), locale)}
        {event.allDay ? null : `, ${formatInZone(start, timeZone, "time")}–${formatInZone(end, timeZone, "time")}`}
      </p>
      <p className="text-muted">
        {event.repeat === "none" ? null : `${t(`ev.repeat.${event.repeat}`)}. `}
        {t("ev.alert")}: {alertName(event.alertMinutes).toLowerCase()}. {event.ownerName}
      </p>
      {event.notes ? <div className="md" dangerouslySetInnerHTML={{ __html: renderMarkdown(event.notes, calloutLabels(t)) }} /> : null}
    </div>
  );
}
