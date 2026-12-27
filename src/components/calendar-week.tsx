"use client";

import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { Repeat2 } from "lucide-react";
import { ItemIcon, isBar, isOn, itemTime, type CalendarItem } from "@/components/calendar-items";
import { columnAt, type GridProps } from "@/components/calendar-month";
import { cardKeys } from "@/components/card-keys";
import { useI18n } from "@/components/i18n-provider";
import { useTick } from "@/components/time";
import { addDays, daysBetween, lanes, minuteOfDay, sideBySide } from "@/lib/calendar";
import { dayKey, formatDay, weekdayNames } from "@/lib/time";
import { cn } from "@/lib/utils";

const DAY_MINUTES = 1440;
const STEP = 15;
/** The height of an hour, as in `.cal-hours-grid`. */
const HOUR_PX = 46;
const HOURS = Array.from({ length: 24 }, (_, hour) => hour);
const clock = (minute: number) => `${String(Math.floor(minute / 60) % 24).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
const percent = (minute: number) => `${(minute / DAY_MINUTES) * 100}%`;

/** The minute of the day under the pointer, on a quarter of an hour. */
const minuteAt = (event: { clientY: number }, column: Element) => {
  const box = column.getBoundingClientRect();
  return Math.min(DAY_MINUTES - STEP, Math.max(0, Math.floor((((event.clientY - box.top) / box.height) * DAY_MINUTES) / STEP) * STEP));
};

/** Seven days against the hours. The background is the sky of that hour: night work is seen before it is read. */
export function Week({ items, from, today, selected, dragging, onSelect, onOpen, onCreate, canMove, onGrab, onDrop, onNudge }: GridProps) {
  const { t, locale, timeZone } = useI18n();
  const days = Array.from({ length: 7 }, (_, index) => addDays(from, index));
  const names = weekdayNames(locale);
  const scroller = useRef<HTMLDivElement>(null);
  const [over, setOver] = useState<{ day: string; minute: number | null } | null>(null);
  const now = useTick(60_000);

  const bars = lanes(items.filter(isBar), from);
  const barRows = Math.max(1, ...bars.map((bar) => bar.lane + 1));
  const timed = items.filter((item) => !isBar(item));

  // The day begins where there is something to see: shortly before now, or in the morning.
  const holdsToday = today >= from && today < addDays(from, 7);
  useEffect(() => {
    const area = scroller.current;
    const grid = area?.querySelector<HTMLElement>(".cal-hours-grid");
    if (!area || !grid) return;
    const hour = holdsToday ? Math.max(0, Math.floor(minuteOfDay(new Date(), timeZone) / 60) - 2) : 7;
    area.scrollTop = (grid.offsetHeight / 24) * hour;
    // On a phone a week is wider than the screen.
    area.scrollLeft = holdsToday ? ((area.scrollWidth - 52) / 7) * daysBetween(from, today) : 0;
  }, [from, today, holdsToday, timeZone]);

  const drag = (item: CalendarItem, day: string) => ({
    draggable: canMove(item),
    onDragEnd: () => onGrab(null, "", null),
    onKeyDown: (event: React.KeyboardEvent<HTMLElement>) => cardKeys(event, canMove(item) ? (x: number, y: number) => onNudge(item, isBar(item) ? x + y * 7 : x, isBar(item) ? 0 : y * STEP) : null),
    onDragStart: (event: React.DragEvent<HTMLElement>) => {
      event.dataTransfer.setData("text/plain", item.title);
      event.dataTransfer.effectAllowed = "move";
      const column = event.currentTarget.closest(".cal-column");
      // A bar is held by the day under the pointer, a block by the minute.
      if (column) onGrab(item, day, minuteAt(event, column));
      else onGrab(item, days[columnAt({ clientX: event.clientX, currentTarget: event.currentTarget.parentElement! })]!, null);
    },
  });

  return (
    <div className="panel" data-dragging={dragging !== null}>
      <div ref={scroller} className="cal-hours">
        <div className="cal-hours-head">
          <span className="cal-gutter" />
          <div className="grid grid-cols-7">
            {days.map((day, index) => (
              <button key={day} type="button" onClick={() => onSelect(day)} aria-pressed={day === selected} aria-label={formatDay(day, locale)} data-today={day === today} className="cal-day-head">
                {names[index]} <span className="reading">{Number(day.slice(8))}</span>
              </button>
            ))}
          </div>
          <span className="cal-gutter grid place-items-center px-1 text-center text-[12px] leading-tight text-faint [font-stretch:86%]">{t("cal.allDay")}</span>
          <div
            className="cal-bars"
            style={{ gridTemplateRows: `repeat(${barRows}, 24px)` }}
            onDragOver={(event) => {
              if (!dragging) return;
              event.preventDefault();
              setOver({ day: days[columnAt(event)]!, minute: null });
            }}
            onDragLeave={() => setOver(null)}
            onDrop={(event) => {
              event.preventDefault();
              setOver(null);
              onDrop(days[columnAt(event)]!, null);
            }}
          >
            {days.map((day, index) => (
              <span key={day} aria-hidden className={cn("border-l border-line", over?.day === day && over.minute === null && "bg-accent/15")} style={{ gridColumn: index + 1, gridRow: "1 / -1" }} />
            ))}
            {bars.map(({ item, column, span, lane }) => (
              <button key={item.key} type="button" data-card={item.card} data-look={item.look} data-type={item.type} data-starts={item.first >= from} data-ends={item.last < addDays(from, 7)} onClick={() => onOpen(item)} title={[item.title, item.who].filter(Boolean).join(", ")} className="cal-chip" style={{ gridColumn: `${column + 1} / span ${span}`, gridRow: lane + 1 }} {...drag(item, item.first)}>
                <ItemIcon item={item} className="shrink-0" /> <span className="truncate">{item.title}</span>
              </button>
            ))}
          </div>
        </div>
          <div className="cal-hours-grid">
            <div aria-hidden className="cal-gutter">
              {HOURS.slice(1).map((hour) => (
                <span key={hour} className="figure absolute right-2 -translate-y-1/2 text-[11.5px] text-faint" style={{ top: percent(hour * 60) }}>
                  {clock(hour * 60)}
                </span>
              ))}
            </div>
            {days.map((day) => (
              <Column key={day} day={day} isToday={day === today} over={over?.day === day && over.minute !== null ? Math.max(0, over.minute - (dragging?.offset ?? 0)) : null} onCreate={onCreate} dragging={dragging !== null} onOver={(minute) => setOver(minute === null ? null : { day, minute })} onDrop={(minute) => onDrop(day, minute)}>
                {sideBySide(
                  timed
                    .filter((item) => isOn(item, day))
                    .map((item) => {
                      const start = item.first === day ? minuteOfDay(item.start, timeZone) : 0;
                      const end = item.last === day ? minuteOfDay(item.end, timeZone) || DAY_MINUTES : DAY_MINUTES;
                      // Never thinner than one line of text, and never past midnight.
                      const to = Math.min(DAY_MINUTES, Math.max(end, start + 30));
                      const from = Math.min(start, to - 30);
                      // How many lines of a title fit over the time.
                      return { item, from, to, lines: Math.max(1, Math.floor((((to - from) / 60) * HOUR_PX - 26) / 16)) };
                    }),
                ).map(({ item, from: start, to, lines, column, of }) => (
                  <button
                    key={item.key}
                    type="button"
                    data-card={item.card}
                    data-look={item.look}
                    data-type={item.type}
                    data-done={item.done}
                    data-short={to - start < 60}
                    data-line={lines === 1}
                    onClick={() => onOpen(item)}
                    onPointerDown={(event) => event.stopPropagation()}
                    title={[itemTime(item, timeZone), item.title, item.who].filter(Boolean).join(", ")}
                    className="cal-block"
                    style={{ top: percent(start), height: percent(to - start), left: `${(column / of) * 100}%`, width: `${100 / of}%`, "--lines": lines } as CSSProperties}
                    {...drag(item, day)}
                  >
                    <span className="cal-block-in">
                      <ItemIcon item={item} className="cal-block-icon" />
                      <span className="min-w-0">
                        <span className="cal-block-title">{item.title}</span>
                        <span className="cal-block-time">
                          {itemTime(item, timeZone)}
                          {item.repeats ? <Repeat2 size={11} aria-label={t("cal.repeats")} /> : null}
                        </span>
                      </span>
                    </span>
                  </button>
                ))}
                {day === dayKey(new Date(now), timeZone) ? <span aria-hidden className="cal-now" suppressHydrationWarning style={{ top: percent(minuteOfDay(new Date(now), timeZone)) }} /> : null}
              </Column>
            ))}
          </div>
      </div>
    </div>
  );
}

/** One day. A mouse draws a new event from its start to its end; a finger, which has to scroll, taps for an hour. */
function Column({ day, isToday, over, dragging, onOver, onDrop, onCreate, children }: { day: string; isToday: boolean; over: number | null; dragging: boolean; onOver: (minute: number | null) => void; onDrop: (minute: number) => void; onCreate: GridProps["onCreate"]; children: React.ReactNode }) {
  const [draft, setDraft] = useState<{ from: number; to: number } | null>(null);
  const start = (event: PointerEvent<HTMLDivElement>) => {
    if (!onCreate || event.button !== 0 || event.pointerType !== "mouse") return;
    const minute = minuteAt(event, event.currentTarget);
    event.currentTarget.setPointerCapture(event.pointerId);
    setDraft({ from: minute, to: minute });
  };
  const span = draft ? { from: Math.min(draft.from, draft.to), to: Math.max(draft.from, draft.to) + STEP } : null;
  return (
    <div
      className="cal-column"
      data-today={isToday}
      onPointerDown={start}
      onPointerMove={(event) => draft && setDraft({ ...draft, to: minuteAt(event, event.currentTarget) })}
      onPointerUp={() => {
        if (!span) return;
        setDraft(null);
        onCreate?.(day, span.from, span.to - span.from > STEP ? span.to : span.from + 60);
      }}
      onPointerCancel={() => setDraft(null)}
      onClick={(event) => {
        if ((event.nativeEvent as globalThis.PointerEvent).pointerType === "mouse" || event.target !== event.currentTarget) return;
        const minute = minuteAt(event, event.currentTarget);
        onCreate?.(day, minute - (minute % 30), minute - (minute % 30) + 60);
      }}
      onDragOver={(event) => {
        if (!dragging) return;
        event.preventDefault();
        onOver(minuteAt(event, event.currentTarget));
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) onOver(null);
      }}
      onDrop={(event) => {
        event.preventDefault();
        onOver(null);
        onDrop(minuteAt(event, event.currentTarget));
      }}
    >
      {children}
      {span ? (
        <span aria-hidden className="cal-draft figure" style={{ top: percent(span.from), height: percent(span.to - span.from) }}>
          {clock(span.from)}–{clock(span.to)}
        </span>
      ) : null}
      {over !== null ? (
        <span aria-hidden className="cal-drop figure" style={{ top: percent(over) }}>
          {clock(over)}
        </span>
      ) : null}
    </div>
  );
}
