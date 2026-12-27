"use client";

import { useState, type KeyboardEvent, type MouseEvent } from "react";
import { Plus } from "lucide-react";
import { ItemIcon, isOn, itemTime, type CalendarItem } from "@/components/calendar-items";
import { cardKeys } from "@/components/card-keys";
import { useI18n } from "@/components/i18n-provider";
import { addDays, daysBetween, lanes } from "@/lib/calendar";
import { formatDay, formatInZone, weekdayNames } from "@/lib/time";
import { cn } from "@/lib/utils";

/** What both grids need from the page around them. */
export type GridProps = {
  items: CalendarItem[];
  from: string;
  to: string;
  today: string;
  selected: string;
  /** Something is being dragged. `offset` is how many minutes below its start it is held. */
  dragging: { offset: number } | null;
  onSelect: (day: string) => void;
  onOpen: (item: CalendarItem) => void;
  /** Null where this person may not plan events. */
  onCreate: ((day: string, from?: number, to?: number) => void) | null;
  canMove: (item: CalendarItem) => boolean;
  onGrab: (item: CalendarItem | null, day: string, minute: number | null) => void;
  onDrop: (day: string, minute: number | null) => void;
  /** The same with the keyboard: Shift and an arrow. */
  onNudge: (item: CalendarItem, days: number, minutes: number) => void;
};

/** Which of the seven columns the pointer is over. */
export const columnAt = (event: { clientX: number; currentTarget: Element }) => {
  const box = event.currentTarget.getBoundingClientRect();
  return Math.min(6, Math.max(0, Math.floor(((event.clientX - box.left) / box.width) * 7)));
};

/** On a date the arrows walk through the days. */
function dateKeys(event: KeyboardEvent<HTMLElement>, day: string) {
  const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
  if (!step || event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return;
  event.preventDefault();
  document.querySelector<HTMLElement>(`[data-day="${addDays(day, step)}"]`)?.focus();
}

export function Weekdays({ from, today, className }: { from: string; today: string; className?: string }) {
  const { locale } = useI18n();
  const now = today >= from && today < addDays(from, 7) ? daysBetween(from, today) : -1;
  return (
    <div className={cn("cal-weekdays", className)} aria-hidden>
      {weekdayNames(locale).map((name, index) => (
        <span key={name} className={cn(index > 4 && "text-faint", index === now && "text-accent!")}>
          {name}
        </span>
      ))}
    </div>
  );
}

const ROWS = 4;

export function Month({ month, ...grid }: GridProps & { /** "2026-12": the other days of the grid step back. */ month: string }) {
  const weeks = Array.from({ length: daysBetween(grid.from, grid.to) / 7 }, (_, index) => addDays(grid.from, index * 7));
  return (
    <div className="panel cal-month" data-dragging={grid.dragging !== null}>
      <Weekdays from={grid.from} today={grid.today} />
      {weeks.map((week) => (
        <WeekRow key={week} week={week} month={month} {...grid} />
      ))}
    </div>
  );
}

function WeekRow({ week, month, items, today, selected, dragging, onSelect, onOpen, onCreate, canMove, onGrab, onDrop, onNudge }: GridProps & { week: string; month: string }) {
  const { t, locale, timeZone } = useI18n();
  const [over, setOver] = useState<number | null>(null);
  const placed = lanes(items, week);
  const days = Array.from({ length: 7 }, (_, index) => addDays(week, index));
  const covers = (bar: (typeof placed)[number], column: number) => bar.column <= column && column < bar.column + bar.span;
  const hidden = days.map((_, column) => placed.filter((bar) => bar.lane >= ROWS - 1 && covers(bar, column)).length);
  // The last row says "+3"; a single card fits there itself.
  const shown = placed.filter((bar) => bar.lane < ROWS - 1 || (bar.lane === ROWS - 1 && days.every((_, column) => !covers(bar, column) || hidden[column] === 1)));
  const left = days.map((_, column) => placed.filter((bar) => covers(bar, column)).length - shown.filter((bar) => covers(bar, column)).length);
  const pressed = (event: MouseEvent) => days[columnAt(event as MouseEvent & { currentTarget: Element })]!;

  return (
    <div
      className="cal-week"
      onClick={(event) => onSelect(pressed(event))}
      onDoubleClick={(event) => onCreate?.(pressed(event))}
      onDragOver={(event) => {
        if (!dragging) return;
        event.preventDefault();
        setOver(columnAt(event));
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(null);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setOver(null);
        onDrop(days[columnAt(event)]!, null);
      }}
    >
      {days.map((day, column) => {
        const here = items.filter((item) => isOn(item, day));
        return (
          <div key={day} className="cal-cell" style={{ gridColumn: column + 1 }} data-today={day === today} data-selected={day === selected} data-other={!day.startsWith(month)} data-weekend={column > 4} data-over={over === column}>
            <button type="button" data-day={day} tabIndex={day === selected ? 0 : -1} onKeyDown={(event) => dateKeys(event, day)} onFocus={() => onSelect(day)} onClick={() => onSelect(day)} aria-pressed={day === selected} aria-label={`${formatDay(day, locale)}. ${t("cal.count", { count: here.length })}`} className="cal-date">
              {Number(day.slice(8))}
            </button>
            {onCreate ? (
              <button
                type="button"
                tabIndex={-1}
                onClick={(event) => {
                  event.stopPropagation();
                  onCreate(day);
                }}
                aria-hidden
                title={t("cal.new")}
                className="cal-plus"
              >
                <Plus size={14} />
              </button>
            ) : null}
            {/* On a phone there is room for a sign that something is there; the list under the grid says what. */}
            <span className="cal-dots" aria-hidden>
              {here.slice(0, 4).map((item) => (
                <span key={item.key} data-look={item.look} data-type={item.type} />
              ))}
            </span>
          </div>
        );
      })}
      {shown.map(({ item, column, span, lane }) => (
        <button
          key={item.key}
          type="button"
          data-card={item.card}
          data-look={item.look}
          data-type={item.type}
          data-done={item.done}
          data-starts={item.first >= week}
          data-ends={item.last < addDays(week, 7)}
          draggable={canMove(item)}
          onDragStart={(event) => {
            event.dataTransfer.setData("text/plain", item.title);
            event.dataTransfer.effectAllowed = "move";
            onGrab(item, days[columnAt({ clientX: event.clientX, currentTarget: event.currentTarget.parentElement! })]!, null);
          }}
          onDragEnd={() => onGrab(null, "", null)}
          onClick={(event) => {
            event.stopPropagation();
            onOpen(item);
          }}
          onDoubleClick={(event) => event.stopPropagation()}
          onKeyDown={(event) => cardKeys(event, canMove(item) ? (x, y) => onNudge(item, x + y * 7, 0) : null)}
          title={[itemTime(item, timeZone), item.title, item.who].filter(Boolean).join(", ")}
          className="cal-chip"
          style={{ gridColumn: `${column + 1} / span ${span}`, gridRow: lane + 2 }}
        >
          <ItemIcon item={item} className="shrink-0" />
          {item.allDay || item.first < week ? null : <span className="text-muted">{formatInZone(item.start, timeZone, "time")}</span>}
          <span className="truncate">{item.title}</span>
        </button>
      ))}
      {left.map((count, column) =>
        count > 0 ? (
          <button key={column} type="button" onClick={() => onSelect(days[column]!)} className="cal-more" style={{ gridColumn: column + 1, gridRow: ROWS + 1 }}>
            {t("cal.more", { count })}
          </button>
        ) : null,
      )}
    </div>
  );
}
