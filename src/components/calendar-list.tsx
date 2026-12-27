"use client";

import { CalendarPlus, Plus, Repeat2 } from "lucide-react";
import { ItemIcon, byClock, isOn, itemTime, type CalendarItem } from "@/components/calendar-items";
import { cardKeys } from "@/components/card-keys";
import { FinishButton } from "@/components/finish-button";
import { ActionButton } from "@/components/form";
import { useI18n } from "@/components/i18n-provider";
import { Panel, PanelHeader } from "@/components/ui";
import { addDays, daysBetween, instantOf, weekday } from "@/lib/calendar";
import type { TaskRow } from "@/lib/ops/queries";
import { formatDay, formatMonth, weekdayNames } from "@/lib/time";
import { cn } from "@/lib/utils";

/** A deadline that names only a day means the end of the working day. */
export const WORK_ENDS = 18 * 60;

type RowProps = { item: CalendarItem; onOpen: (item: CalendarItem) => void; onNudge: ((item: CalendarItem, days: number) => void) | null };

function ItemRow({ item, onOpen, onNudge }: RowProps) {
  const { t, timeZone } = useI18n();
  const time = itemTime(item, timeZone);
  return (
    <li className="flex items-center pr-2">
      <button type="button" data-card={item.card} data-look={item.look} onClick={() => onOpen(item)} onKeyDown={(event) => cardKeys(event, onNudge ? (x, y) => onNudge(item, x || y) : null)} className="row cal-row">
        <span className="cal-row-icon" data-type={item.type}>
          <ItemIcon item={item} size={15} />
        </span>
        <span className="min-w-0 flex-1">
          <span className={cn("block truncate text-[14px] font-medium", item.done && "text-muted line-through")}>{item.title}</span>
          <span className="flex items-center gap-1.5 truncate text-[13px] text-muted">
            <span className={cn(time && "figure text-[12.5px]")}>{time || t("cal.allDay")}</span>
            {item.repeats ? <Repeat2 size={12} aria-label={t("cal.repeats")} className="shrink-0" /> : null}
            {item.who ? <span className="truncate">{item.who}</span> : null}
          </span>
        </span>
      </button>
      {onNudge && !item.done && item.type === "task" ? <FinishButton url={`/api/tasks/${item.id}`} title={item.title} body={{ status: "done" }} undo={{ status: item.status }} toast={t("tk.moved", { ref: item.title, status: t("tk.status.done") })} /> : null}
      {onNudge && !item.done && item.type === "reminder" ? <FinishButton url={`/api/reminders/${item.id}`} title={item.title} body={{ done: true }} undo={{ done: false }} toast={t("rem.finished")} /> : null}
    </li>
  );
}

type ListProps = { items: CalendarItem[]; onOpen: (item: CalendarItem) => void; onCreate: ((day: string) => void) | null; canMove: (item: CalendarItem) => boolean; onNudge: (item: CalendarItem, days: number, minutes: number) => void };

export function DayPanel({ day, items, onOpen, onCreate, canMove, onNudge }: ListProps & { day: string }) {
  const { t, locale } = useI18n();
  const here = items.filter((item) => isOn(item, day)).sort(byClock);
  return (
    <Panel as="section">
      <PanelHeader
        title={<span className="block first-letter:uppercase">{formatDay(day, locale)}</span>}
        action={
          onCreate ? (
            <button type="button" onClick={() => onCreate(day)} title={t("cal.new")} aria-label={t("cal.new")} className="tool -mr-2">
              <Plus size={17} />
            </button>
          ) : null
        }
      />
      {here.length === 0 ? (
        <p className="px-4 py-4 text-[14px] text-muted">{t("cal.empty")}</p>
      ) : (
        <ul className="divide-y divide-line">
          {here.map((item) => (
            <ItemRow key={item.key} item={item} onOpen={onOpen} onNudge={canMove(item) ? (moved, days) => onNudge(moved, days, 0) : null} />
          ))}
        </ul>
      )}
    </Panel>
  );
}

/** Work without a day. It is dragged onto one, or put on the chosen day with the button. */
export function Unplanned({ tasks, day, canPlan, onOpen, onGrab }: { tasks: TaskRow[]; day: string; canPlan: boolean; onOpen: (task: TaskRow) => void; /** Null when it is let go. */ onGrab: (task: TaskRow | null) => void }) {
  const { t, locale, timeZone } = useI18n();
  if (tasks.length === 0) return null;
  return (
    <Panel as="section">
      <PanelHeader title={t("cal.unplanned")} subtitle={canPlan ? <span className="max-xl:hidden">{t("cal.unplannedHint")}</span> : undefined} />
      <ul className="max-h-[420px] divide-y divide-line overflow-y-auto">
        {tasks.map((task) => (
          <li
            key={task.id}
            draggable={canPlan}
            onDragStart={(event) => {
              event.dataTransfer.setData("text/plain", task.ref);
              event.dataTransfer.effectAllowed = "move";
              onGrab(task);
            }}
            onDragEnd={() => onGrab(null)}
            className={cn("flex items-center", canPlan && "cursor-grab")}
          >
            <button type="button" data-look={task.priority} onClick={() => onOpen(task)} className="row cal-row">
              <span className="figure w-6 text-[13px] text-(--tone)">{task.priority.toUpperCase()}</span>
              <span className="min-w-0 flex-1 truncate text-[14px] font-medium">{task.title}</span>
            </button>
            {canPlan ? (
              <span className="pr-2">
                <ActionButton url={`/api/tasks/${task.id}`} method="PATCH" body={{ dueAt: instantOf(day, WORK_ENDS, timeZone) }} undo={{ dueAt: null }} toast={t("cal.planned", { day: formatDay(day, locale, false) })} title={t("cal.plan", { day: formatDay(day, locale, false) })} className="tool">
                  <CalendarPlus size={16} />
                </ActionButton>
              </span>
            ) : null}
          </li>
        ))}
      </ul>
    </Panel>
  );
}

/** Thirty days as a list: the days that hold something, and today in any case. */
export function Agenda({ from, to, today, ...list }: ListProps & { from: string; to: string; today: string }) {
  const { t, locale } = useI18n();
  const names = weekdayNames(locale);
  const days = Array.from({ length: daysBetween(from, to) }, (_, index) => addDays(from, index)).filter((day) => day === today || list.items.some((item) => isOn(item, day)));
  if (days.length === 0) return <Panel className="px-5 py-9 text-[14px] text-muted">{t("cal.nothing")}</Panel>;
  return (
    <Panel as="section" className="divide-y divide-line">
      {days.map((day, index) => {
        const here = list.items.filter((item) => isOn(item, day)).sort(byClock);
        return (
          <section key={day} className="cal-agenda-day" data-today={day === today}>
            <h2 className="cal-agenda-date" aria-label={formatDay(day, locale)}>
              <span className="reading text-[26px] leading-none">{Number(day.slice(8))}</span>
              <span className="text-[13px] font-medium text-muted">{day === today ? t("cal.today") : names[weekday(day)]}</span>
              {day.slice(0, 7) !== days[index - 1]?.slice(0, 7) ? <span className="text-[13px] font-normal text-faint">{formatMonth(day, locale).split(" ")[0]}</span> : null}
            </h2>
            {here.length === 0 ? (
              <p className="px-4 py-4 text-[14px] text-muted">{t("cal.empty")}</p>
            ) : (
              <ul className="min-w-0 flex-1 divide-y divide-line">
                {here.map((item) => (
                  <ItemRow key={item.key} item={item} onOpen={list.onOpen} onNudge={list.canMove(item) ? (moved, count) => list.onNudge(moved, count, 0) : null} />
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </Panel>
  );
}
