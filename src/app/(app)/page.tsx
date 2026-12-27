import type { ReactNode } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { AuroraScene } from "@/components/aurora-scene";
import { KindIcon, calendarItems, isOn, itemHref } from "@/components/calendar-items";
import { DayRibbon } from "@/components/day-ribbon";
import { FinishButton } from "@/components/finish-button";
import { ActionButton } from "@/components/form";
import { SectionIcon } from "@/components/section-icon";
import { Time } from "@/components/time";
import { Meter, Panel, PanelHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { addDays, dayStart, minuteOfDay, type EventKind } from "@/lib/calendar";
import { getI18n } from "@/lib/i18n";
import { getCalendar } from "@/lib/ops/calendar";
import { getDeck, getPulse } from "@/lib/ops/queries";
import { canWrite } from "@/lib/rbac";
import type { SectionKey } from "@/lib/sections";
import { getSettings, sectionsFor } from "@/lib/settings";
import { dayKey, formatDay } from "@/lib/time";
import { cn } from "@/lib/utils";

/** By the clock of the reader; a night shift is greeted without wishing it a good night. */
const GREETINGS = [
  [5, "deck.hello"],
  [11, "deck.hello.morning"],
  [18, "deck.hello.day"],
  [23, "deck.hello.evening"],
  [24, "deck.hello"],
] as const;
/** How far ahead the list of events looks. */
const AHEAD_DAYS = 7;

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("nav.deck") };
}

export default async function DeckPage() {
  const [user, { t, locale }, settings] = await Promise.all([requireUser(), getI18n(), getSettings()]);
  const open = await sectionsFor(user.role);
  const now = new Date();
  const today = dayKey(now, user.timezone);
  const until = addDays(today, AHEAD_DAYS);
  const [deck, pulse, data] = await Promise.all([getDeck(user.id, open), getPulse(user.id, open), getCalendar(user.id, open, dayStart(today, user.timezone), dayStart(until, user.timezone))]);
  const items = calendarItems(data, today, until, user.timezone, user.id).filter((item) => item.layer !== "team");
  // Only the next day of a series: a daily one would leave no room for the rest.
  const coming = items.filter((item) => item.type === "event" && item.end > now).sort((a, b) => a.start.getTime() - b.start.getTime());
  const ahead = coming.filter((item, index) => coming.findIndex((other) => other.id === item.id) === index).slice(0, 6);
  const hour = minuteOfDay(now, user.timezone) / 60;
  const hello = GREETINGS.find(([before]) => hour < before)![1];
  const panel = (section: SectionKey, title: string, none: string, rows: ReactNode[], href = `/${section}`) =>
    open.has(section) ? (
      <Panel as="section">
        <PanelHeader
          title={title}
          action={
            <Link href={href} className="btn btn-ghost btn-sm">
              {t("common.viewAll")}
            </Link>
          }
        />
        {rows.length === 0 ? <p className="px-4 py-4 text-[14px] text-muted">{none}</p> : <ul className="divide-y divide-line">{rows}</ul>}
      </Panel>
    ) : null;

  const canTask = canWrite(user, "task:manage");
  const canRemind = canWrite(user, "reminder:manage");
  const taskLink = (task: { id: number; title: string; priority: string; dueAt: Date | null }) => (
    <Link href={`/tasks?open=${task.id}`} className="row min-w-0 flex-1">
      <span className="figure w-6 text-[13px] text-muted">{task.priority.toUpperCase()}</span>
      <span className="min-w-0 flex-1 truncate text-[14px] font-medium">{task.title}</span>
      {task.dueAt ? <Time value={task.dueAt} style="relative" className={cn("text-[13px]", task.dueAt < now ? "text-danger" : "text-muted")} /> : null}
    </Link>
  );

  return (
    <div className="space-y-5">
      <section className="deck-hero -mt-5! sm:-mt-7!">
        <AuroraScene variant="hero" effects={user.preferences.effects ?? settings.effects} />
        <div>
          <h1 className="text-[clamp(20px,2vw,24px)]">{t(hello, { name: user.name.split(" ")[0]! })}</h1>
          <p className="mt-1.5 flex items-center gap-2.5 text-[14px]">
            <span className={cn("beacon", pulse.overdue > 0 && "bg-fire")} />
            <span className="text-muted first-letter:uppercase">{formatDay(today, locale)}</span>
            {pulse.overdue > 0 ? t("deck.overdue", { count: pulse.overdue }) : pulse.tasks > 0 ? t("deck.open", { count: pulse.tasks }) : t("deck.calm")}
          </p>
        </div>
      </section>

      {open.has("calendar") ? <DayRibbon items={items.filter((item) => isOn(item, today))} day={today} /> : null}

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <div className="space-y-4">
          {panel(
            "tasks", t("deck.tasks"), t("deck.noTasks"),
            deck.tasks.map((task) => (
              <li key={task.id} className={cn("flex items-center", canTask && "pl-2 [&>a]:pl-2")}>
                {canTask ? <FinishButton url={`/api/tasks/${task.id}`} title={task.title} body={{ status: "done" }} undo={{ status: task.status }} toast={t("tk.moved", { ref: task.ref, status: t("tk.status.done") })} /> : null}
                {taskLink(task)}
              </li>
            )),
          )}
          {deck.unowned.length > 0
            ? panel(
                "tasks", t("deck.unowned"), "",
                deck.unowned.map((task) => (
                  <li key={task.id} className="flex items-center pr-3">
                    {taskLink(task)}
                    {canTask ? (
                      <ActionButton url={`/api/tasks/${task.id}`} method="PATCH" body={{ assigneeId: user.id }} undo={{ assigneeId: null }} toast={t("deck.taken", { ref: task.ref })}>
                        {t("deck.take")}
                      </ActionButton>
                    ) : null}
                  </li>
                )),
                "/tasks?assignee=none",
              )
            : null}
          {panel(
            "reminders", t("deck.reminders"), t("deck.noReminders"),
            deck.reminders.map((reminder) => (
              <li key={reminder.id} className={cn("flex items-center", canRemind && "pl-2 [&>a]:pl-2")}>
                {canRemind ? <FinishButton url={`/api/reminders/${reminder.id}`} title={reminder.title} body={{ done: true }} undo={{ done: false }} toast={t("rem.finished")} /> : null}
                <Link href="/reminders" className="row min-w-0 flex-1">
                  <span className="min-w-0 flex-1 truncate text-[14px] font-medium">{reminder.title}</span>
                  <Time value={reminder.dueAt} style="relative" className={cn("text-[13px]", reminder.dueAt < now ? "text-danger" : "text-muted")} />
                </Link>
              </li>
            )),
          )}
        </div>
        <div className="space-y-4">
          {panel(
            "calendar", t("deck.ahead"), t("deck.noAhead"),
            ahead.map((item) => (
              <li key={item.key}>
                <Link href={itemHref(item)} data-look={item.look} className="row">
                  <KindIcon kind={item.look as EventKind} size={17} className="shrink-0 text-(--tone)" />
                  <span className="min-w-0 flex-1 truncate text-[14px] font-medium">{item.title}</span>
                  {item.start <= now ? <span className="text-[13px] font-medium text-ok">{t("deck.now")}</span> : item.allDay ? <span className="text-[13px] text-muted">{formatDay(item.first, locale, false)}</span> : <Time value={item.start} style="relative" className="text-[13px] text-muted" />}
                </Link>
              </li>
            )),
          )}
          {deck.running.length > 0
            ? panel(
                "runbooks", t("deck.running"), "",
                deck.running.map((run) => {
                  const done = run.steps.filter((step) => step.done).length;
                  return (
                    <li key={run.id}>
                      <Link href={`/runbooks/${run.slug}`} className="row">
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[14px] font-medium">{run.title}</span>
                          <span className="block text-[13px] text-muted">
                            {run.startedByName ? `${run.startedByName}, ` : ""}
                            <Time value={run.startedAt} style="relative" />
                          </span>
                        </span>
                        <Meter value={run.steps.length ? done / run.steps.length : 0} label={t("rb.stepCount", { count: run.steps.length })} className="w-28 shrink-0" />
                        <span className="figure w-12 text-right text-[13px]">
                          {done}/{run.steps.length}
                        </span>
                      </Link>
                    </li>
                  );
                }),
              )
            : null}
          <Panel as="section">
            <PanelHeader title={t("deck.recent")} />
            {deck.recent.length === 0 ? <p className="px-4 py-4 text-[14px] text-muted">{t("deck.noRecent")}</p> : null}
            <ul className="divide-y divide-line">
              {deck.recent.map((item) => (
                <li key={item.href}>
                  <Link href={item.href} className="row">
                    <SectionIcon section={item.section} className="shrink-0 text-muted" />
                    <span className="min-w-0 flex-1 truncate text-[14px] font-medium">{item.title}</span>
                    <Time value={item.updatedAt} style="relative" className="text-[13px] text-muted" />
                  </Link>
                </li>
              ))}
            </ul>
          </Panel>
        </div>
      </div>
    </div>
  );
}
