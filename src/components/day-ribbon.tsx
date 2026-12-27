"use client";

import Link from "next/link";
import { ItemIcon, isBar, itemHref, itemTime, type CalendarItem } from "@/components/calendar-items";
import { useI18n } from "@/components/i18n-provider";
import { useTick } from "@/components/time";
import { minuteOfDay, sideBySide } from "@/lib/calendar";
import { formatInZone } from "@/lib/time";

const DAY_MINUTES = 1440;
/** Room for an icon, a time and a few letters, as a share of the day. */
const NARROWEST = 230;
const ROWS = 3;
const percent = (minute: number) => `${(minute / DAY_MINUTES) * 100}%`;

/** Today from midnight to midnight under the sky of its hours: what is over, what is on, what is still to come. */
export function DayRibbon({ items, day }: { items: CalendarItem[]; day: string }) {
  const { t, timeZone } = useI18n();
  const now = new Date(useTick(30_000));
  const bars = items.filter(isBar);
  const blocks = sideBySide(
    items
      .filter((item) => !isBar(item))
      .map((item) => {
        const start = item.first < day ? 0 : minuteOfDay(item.start, timeZone);
        const end = item.last > day ? DAY_MINUTES : minuteOfDay(item.end, timeZone) || DAY_MINUTES;
        const to = Math.min(DAY_MINUTES, Math.max(end, start + NARROWEST));
        return { item, from: Math.min(start, to - NARROWEST), to };
      }),
  );
  const rows = Math.min(ROWS, Math.max(1, ...blocks.map((block) => block.column + 1)));
  const left = blocks.filter((block) => block.column >= ROWS).length;
  return (
    <section aria-label={t("deck.today")} className="ribbon panel">
      {bars.length > 0 ? (
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line px-3 py-1.5 text-[13px]">
          {bars.map((item) => (
            <Link key={item.key} href={itemHref(item)} data-look={item.look} className="inline-flex items-center gap-1.5 font-medium hover:underline">
              <ItemIcon item={item} className="text-(--tone)" /> {item.title}
            </Link>
          ))}
        </p>
      ) : null}
      <div className="ribbon-sky" style={{ height: rows * 32 + 12 }}>
        {blocks
          .filter((block) => block.column < ROWS)
          .map(({ item, from, to, column }) => (
            <Link key={item.key} href={itemHref(item)} data-look={item.look} data-type={item.type} data-done={item.done || item.end < now} title={`${itemTime(item, timeZone)} ${item.title}`} className="cal-chip ribbon-item" style={{ left: percent(from), width: percent(to - from), top: column * 32 + 6 }} suppressHydrationWarning>
              <ItemIcon item={item} className="shrink-0" />
              <span className="text-muted">{formatInZone(item.start, timeZone, "time")}</span>
              <span className="truncate">{item.title}</span>
            </Link>
          ))}
        {items.length === 0 ? <p className="absolute inset-0 grid place-items-center text-[13px] text-muted">{t("cal.empty")}</p> : null}
        <span aria-hidden className="ribbon-now" style={{ left: percent(minuteOfDay(now, timeZone)) }} suppressHydrationWarning />
      </div>
      <p aria-hidden className="ribbon-hours figure">
        {[3, 6, 9, 12, 15, 18, 21].map((hour) => (
          <span key={hour} style={{ left: percent(hour * 60) }}>
            {String(hour).padStart(2, "0")}
          </span>
        ))}
      </p>
      {left > 0 ? (
        <Link href={`/calendar?view=week&date=${day}`} className="block border-t border-line px-3 py-1.5 text-[13px] text-muted hover:text-ink">
          {t("cal.more", { count: left })}
        </Link>
      ) : null}
    </section>
  );
}
