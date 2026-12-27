"use client";

import { startTransition, useMemo, useOptimistic, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarSearch, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { ItemIcon, calendarItems, inOrder, movedItem, type CalendarItem } from "@/components/calendar-items";
import { Agenda, DayPanel, Unplanned, WORK_ENDS } from "@/components/calendar-list";
import { Month } from "@/components/calendar-month";
import { Week } from "@/components/calendar-week";
import { useFollow } from "@/components/card-keys";
import { useConsole } from "@/components/console-context";
import { EventCard, EventForm, type Person, type Slot } from "@/components/event-form";
import { ErrorNote, Sheet, useAction } from "@/components/form";
import { useNewForm } from "@/components/hooks";
import { useI18n } from "@/components/i18n-provider";
import { EditReminder } from "@/components/reminder-manager";
import { useKeys, useShortcuts } from "@/components/shortcuts";
import { TaskForm } from "@/components/task-manager";
import { useTick } from "@/components/time";
import { Segmented } from "@/components/ui";
import type { CalendarEvent } from "@/db/schema";
import { LAYERS, VIEWS, addDays, daysBetween, daysOf, instantOf, minuteOfDay, shift, stepOf, type Layer, type View } from "@/lib/calendar";
import { api } from "@/lib/client";
import type { CalendarData } from "@/lib/ops/calendar";
import type { TaskRow } from "@/lib/ops/queries";
import type { Preferences } from "@/lib/preferences";
import type { SectionKey } from "@/lib/sections";
import { dayKey, formatDay, formatDays, formatMonth } from "@/lib/time";
import { cn } from "@/lib/utils";

/** What is open in the side sheet. The day tells which one of a series it is. */
type Opened = { type: CalendarItem["type"]; id: number; day: string | null; start: Date; end: Date };
type Move = { card: string; days: number; minutes: number };

/** Which section a layer comes from: a closed one has nothing to switch. */
const LAYER_SECTION: Record<Layer, SectionKey> = { events: "calendar", tasks: "tasks", team: "tasks", reminders: "reminders" };
const LAYER_LOOK: Record<Layer, Pick<CalendarItem, "type" | "look" | "done">> = {
  events: { type: "event", look: "other", done: false },
  tasks: { type: "task", look: "p2", done: false },
  team: { type: "task", look: "p4", done: false },
  reminders: { type: "reminder", look: "reminder", done: false },
};

type Props = {
  data: CalendarData;
  view: View;
  date: string;
  /** The event the address points at. It may lie outside the days on the screen. */
  linked: Opened | null;
  linkedEvent: CalendarEvent | null;
  me: number;
  /** The events this person may delete or make private. */
  controlled: number[];
  people: Person[];
  saved: Preferences["calendar"];
};

export function Calendar({ data, view, date, linked, linkedEvent, me, controlled, people, saved }: Props) {
  const { t, locale, timeZone } = useI18n();
  const { can, open } = useConsole();
  const { run, error } = useAction();
  const router = useRouter();
  const keys = useKeys();
  const follow = useFollow();
  const [turning, startTurning] = useTransition();
  const jump = useRef<HTMLInputElement>(null);
  const form = useNewForm();

  const today = dayKey(new Date(useTick(60_000)), timeZone);
  const { from, to } = daysOf(view, date);
  const [shownDate, setShownDate] = useState(date);
  const [selected, setSelected] = useState(date);
  if (shownDate !== date) {
    setShownDate(date);
    setSelected(date);
  }
  const [hidden, setHidden] = useState<Layer[]>(saved.hidden);
  const [opened, setOpened] = useState<Opened | null>(linked);
  const [slot, setSlot] = useState<Slot | null>(null);
  const [grabbed, setGrabbed] = useState<{ item: CalendarItem | null; task: TaskRow | null; day: string; minute: number | null } | null>(null);

  /* ------------------------------------------------------------- what is shown */

  const all = useMemo(() => calendarItems(data, from, to, timeZone, me), [data, from, to, timeZone, me]);
  const [items, move] = useOptimistic(all, (current: CalendarItem[], { card, days, minutes }: Move) => current.map((item) => (item.card === card ? movedItem(item, days, minutes, timeZone) : item)).sort(inOrder));
  const layers = LAYERS.filter((layer) => open.has(LAYER_SECTION[layer]));
  const visible = items.filter((item) => !hidden.includes(item.layer));
  /** Kept with the account and not worth a message: the change is on the screen already. */
  const remember = (calendar: Preferences["calendar"]) => void api("/api/profile", { method: "PATCH", body: { preferences: { calendar } } });
  const toggleLayer = (layer: Layer) => {
    const next = hidden.includes(layer) ? hidden.filter((other) => other !== layer) : [...hidden, layer];
    setHidden(next);
    remember({ view, hidden: next });
  };

  /* -------------------------------------------------------------------- moving about */

  const go = (day: string, nextView: View = view) => {
    if (nextView !== view) remember({ view: nextView, hidden });
    startTurning(() => router.push(`/calendar?view=${nextView}&date=${day}`, { scroll: false }));
  };
  const turn = (direction: 1 | -1) => {
    const day = stepOf(view, date, direction);
    const range = daysOf(view, day);
    // Coming back to the present, today is the day people look for.
    const present = view === "month" ? today.slice(0, 7) === day.slice(0, 7) : view === "week" && range.from <= today && today < range.to;
    go(present ? today : day);
  };
  useShortcuts({ "cal.prev": () => turn(-1), "cal.next": () => turn(1), "cal.today": () => go(today), "cal.month": () => go(selected, "month"), "cal.week": () => go(selected, "week"), "cal.agenda": () => go(selected, "agenda") });
  const hint = (name: string, id: Parameters<typeof keys>[0]) => (keys(id) ? `${name} (${keys(id)!.join(" ")})` : name);
  const title = view === "month" ? formatMonth(date, locale) : formatDays(from, addDays(to, -1), locale);

  /* ------------------------------------------------------------- opening and making */

  const place = (day: string, start?: number, end?: number): Slot => {
    const next = Math.ceil((minuteOfDay(new Date(), timeZone) + 1) / 60) * 60;
    const at = start ?? (day === today && next < 24 * 60 ? next : 10 * 60);
    return { startsAt: instantOf(day, at, timeZone), endsAt: instantOf(day, end ?? at + 60, timeZone), allDay: false };
  };
  const create = can.event
    ? (day: string, start?: number, end?: number) => {
        setSlot(place(day, start, end));
        form.show();
      }
    : null;
  const openItem = ({ type, id, day, start, end }: CalendarItem) => setOpened({ type, id, day, start, end });
  const close = () => {
    setOpened(null);
    // Otherwise a reload would open the same event again.
    const params = new URLSearchParams(window.location.search);
    if (!params.has("open")) return;
    params.delete("open");
    window.history.replaceState(null, "", `/calendar?${params}`);
  };
  const event = opened?.type === "event" ? (data.events.find(({ id }) => id === opened.id) ?? (linkedEvent?.id === opened.id ? linkedEvent : null)) : null;
  const task = opened?.type === "task" ? [...data.tasks, ...data.unplanned].find(({ id }) => id === opened.id) : undefined;
  const reminder = opened?.type === "reminder" ? data.reminders.find(({ id }) => id === opened.id) : undefined;

  /* ----------------------------------------------------------------------- moving things */

  const canMove = (item: CalendarItem) => !item.done && { event: can.event, task: can.task, reminder: can.reminder }[item.type];
  /** One after another: with the key held down, the last place has to be the last to arrive. */
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  /** What the server has to store for an item to stand where it is drawn. A series moves as a whole, on the clock of the place it was planned in. */
  const timesOf = (item: CalendarItem) => {
    if (item.type !== "event") return { dueAt: item.start.toISOString() };
    const { startsAt, endsAt, timezone } = data.events.find(({ id }) => id === item.id)!;
    const known = all.find(({ key }) => key === item.key)!;
    const days = daysBetween(dayKey(known.start, timeZone), dayKey(item.start, timeZone));
    const minutes = minuteOfDay(item.start, timeZone) - minuteOfDay(known.start, timeZone);
    return { startsAt: shift(startsAt, timezone, days, minutes), endsAt: shift(endsAt, timezone, days, minutes) };
  };
  const reschedule = (item: CalendarItem, days: number, minutes: number) => {
    if (!canMove(item) || (days === 0 && minutes === 0)) return;
    const next = movedItem(item, days, minutes, timeZone);
    const [body, undo] = [timesOf(next), timesOf(item)];
    const toast = t(item.repeats ? "cal.movedSeries" : "cal.moved", { title: item.title, day: formatDay(next.first, locale, false) });
    const url = item.type === "event" ? `/api/calendar/${item.id}` : `/api/${item.type}s/${item.id}`;
    startTransition(async () => {
      move({ card: item.card, days, minutes });
      await (queue.current = queue.current.then(() => run(url, { method: "PATCH", body }, { toast, undo })));
    });
  };
  const nudge = (item: CalendarItem, days: number, minutes: number) => {
    follow(item.card);
    reschedule(item, days, minutes);
  };
  /** One step later: a browser drops a drag whose source changes while it begins. */
  const grab = (next: typeof grabbed) => void setTimeout(() => setGrabbed(next));
  const drop = (day: string, minute: number | null) => {
    setGrabbed(null);
    if (!grabbed) return;
    const { item, task: plain } = grabbed;
    if (item) return reschedule(item, daysBetween(grabbed.day, day), grabbed.minute === null || minute === null ? 0 : minute - grabbed.minute);
    if (plain) void run(`/api/tasks/${plain.id}`, { method: "PATCH", body: { dueAt: instantOf(day, minute ?? WORK_ENDS, timeZone) } }, { toast: t("cal.planned", { day: formatDay(day, locale, false) }), undo: { dueAt: null } });
  };
  const grid = {
    items: visible, from, to, today, selected, canMove,
    dragging: grabbed ? { offset: grabbed.item && grabbed.minute !== null && grabbed.item.first === grabbed.day ? grabbed.minute - minuteOfDay(grabbed.item.start, timeZone) : 0 } : null,
    onSelect: setSelected, onOpen: openItem, onCreate: create, onNudge: nudge, onDrop: drop,
    onGrab: (item: CalendarItem | null, day: string, minute: number | null) => grab(item ? { item, task: null, day, minute } : null),
  };
  const list = { items: visible, onOpen: openItem, onCreate: create, canMove, onNudge: nudge };

  return (
    <div className="space-y-3">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2.5">
        <div className="mr-auto flex min-w-0 items-center gap-1.5 max-md:flex-1 max-md:basis-3/4">
          <h1 className="reading truncate text-[26px] font-semibold max-sm:text-[21px]" aria-live="polite">
            {title}
          </h1>
          <button type="button" onClick={() => jump.current?.showPicker()} title={t("cal.jump")} aria-label={t("cal.jump")} className="tool relative">
            <CalendarSearch size={18} />
            <input ref={jump} type="date" tabIndex={-1} aria-hidden value={date} onChange={(change) => change.target.value && go(change.target.value)} className="pointer-events-none absolute inset-0 opacity-0" />
          </button>
        </div>
        <div className="flex gap-1 max-md:order-1">
          <button type="button" onClick={() => turn(-1)} title={hint(t("cal.prev"), "cal.prev")} aria-label={t("cal.prev")} className="btn btn-ghost px-2.5">
            <ChevronLeft size={17} />
          </button>
          <button type="button" onClick={() => go(today)} title={hint(t("cal.today"), "cal.today")} className="btn btn-ghost">
            {t("cal.today")}
          </button>
          <button type="button" onClick={() => turn(1)} title={hint(t("cal.next"), "cal.next")} aria-label={t("cal.next")} className="btn btn-ghost px-2.5">
            <ChevronRight size={17} />
          </button>
        </div>
        <div className="max-md:order-1 max-md:flex-1">
          <Segmented label={t("cal.view")} value={view} onChange={(next) => next !== view && go(selected, next)} options={VIEWS.map((value) => ({ value, label: t(`cal.view.${value}`), title: hint(t(`cal.view.${value}`), `cal.${value}`) }))} />
        </div>
        {create ? (
          <button type="button" onClick={() => create(selected)} title={hint(t("cal.new"), "new.calendar")} className="btn btn-primary max-sm:px-2.5">
            <Plus size={16} /> <span className="max-sm:sr-only">{t("cal.new")}</span>
          </button>
        ) : null}
      </header>

      {layers.length > 1 ? (
        <div role="group" aria-label={t("cal.layers")} className="flex gap-1.5 overflow-x-auto [scrollbar-width:none] max-md:-mx-3 max-md:px-3">
          {layers.map((layer) => {
            const on = !hidden.includes(layer);
            return (
              <button key={layer} type="button" aria-pressed={on} onClick={() => toggleLayer(layer)} data-look={LAYER_LOOK[layer].look} className="cal-layer shrink-0">
                <ItemIcon item={LAYER_LOOK[layer]} size={14} className={on ? "text-(--tone)" : undefined} /> {t(`cal.layer.${layer}`)}
              </button>
            );
          })}
        </div>
      ) : null}
      <ErrorNote>{error}</ErrorNote>

      <div className={cn("grid items-start gap-3 transition-opacity xl:grid-cols-[minmax(0,1fr)_300px]", turning && "opacity-60")}>
        {view === "month" ? <Month {...grid} month={date.slice(0, 7)} /> : view === "week" ? <Week {...grid} /> : <Agenda {...list} from={from} to={to} today={today} />}
        <div className="space-y-3">
          {view === "agenda" ? null : <DayPanel {...list} day={selected} />}
          <Unplanned
            tasks={data.unplanned}
            day={view === "agenda" ? today : selected}
            canPlan={can.task}
            onOpen={(row) => setOpened({ type: "task", id: row.id, day: null, start: new Date(), end: new Date() })}
            onGrab={(row) => grab(row ? { item: null, task: row, day: "", minute: null } : null)}
          />
        </div>
      </div>

      <Sheet open={form.open && can.event} onClose={form.close} title={t("cal.new")}>
        <EventForm event={null} slot={slot ?? place(selected)} day={null} people={people} mayDelete onDone={form.close} />
      </Sheet>
      <Sheet open={Boolean(event || task || reminder)} onClose={close} title={event ? t("ev.one") : (task?.ref ?? t("rem.edit"))}>
        {event && can.event ? <EventForm key={event.id} event={event} slot={place(selected)} day={opened!.day} people={people} mayDelete={controlled.includes(event.id)} onDone={close} /> : null}
        {event && !can.event ? <EventCard event={event} start={opened!.start} end={opened!.end} /> : null}
        {task ? <TaskForm key={task.id} task={task} members={people} readOnly={!can.task} onDone={close} /> : null}
        {reminder ? <EditReminder key={reminder.id} reminder={reminder} onDone={close} /> : null}
      </Sheet>
    </div>
  );
}
