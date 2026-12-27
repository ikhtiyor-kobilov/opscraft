"use client";

import { useState } from "react";
import { CornerDownLeft, Flag, Clock3, X } from "lucide-react";
import { usePathname } from "next/navigation";
import { useConsole } from "@/components/console-context";
import { ErrorNote, useAction } from "@/components/form";
import { useI18n } from "@/components/i18n-provider";
import { Overlay } from "@/components/overlay";
import { SectionIcon } from "@/components/section-icon";
import { Kbd, Segmented } from "@/components/ui";
import { parseQuick } from "@/lib/quick";
import type { SectionKey } from "@/lib/sections";
import { dayKey, formatDay, formatInZone } from "@/lib/time";

const HOUR_MS = 3_600_000;
const roundUp = (ms: number, unit: number) => new Date(Math.ceil(ms / unit) * unit).toISOString();
type Kind = "tasks" | "calendar" | "reminders" | "notes";
/** The hour that is meant when only a day was named: the end of a working day for a deadline, its start for the rest. */
const CLOCK: Record<Kind, string> = { tasks: "18:00", calendar: "09:00", reminders: "09:00", notes: "09:00" };
const SAVED: Record<Kind, string> = { tasks: "tk.created", calendar: "cal.created", reminders: "rem.saved", notes: "qa.noteSaved" };

export function useQuickKinds(): Kind[] {
  const { open, can } = useConsole();
  const allowed: Record<Kind, boolean> = { tasks: can.task, calendar: can.event, reminders: can.reminder, notes: can.note };
  return (Object.keys(allowed) as Kind[]).filter((kind) => allowed[kind] && open.has(kind as SectionKey));
}

/** One line instead of a form: what, when and how urgent, read as it is typed. */
export function QuickAdd({ initial, me, onClose }: { initial: string; me: number; onClose: () => void }) {
  const { t, locale, timeZone } = useI18n();
  const { run, pending, error } = useAction();
  const kinds = useQuickKinds();
  const pathname = usePathname();
  const [kind, setKind] = useState<Kind>(() => kinds.find((candidate) => pathname.startsWith(`/${candidate}`)) ?? kinds[0]!);
  const [text, setText] = useState(initial);
  const [ignore, setIgnore] = useState<("when" | "priority")[]>([]);
  // The moment the window was opened: a time that moves while somebody types would be unsettling.
  const [now] = useState(() => new Date());

  const plain = kind === "notes";
  const read = parseQuick(text, { now, timeZone, clock: CLOCK[kind], ignore: plain ? ["when", "priority"] : kind === "tasks" ? ignore : [...ignore, "priority"] });
  // These two make no sense without a time, so one is offered and shown.
  const offered: Partial<Record<Kind, string>> = { reminders: roundUp(now.getTime() + HOUR_MS, 60_000), calendar: roundUp(now.getTime() + 60_000, HOUR_MS) };
  const start = read.when?.start ?? offered[kind] ?? null;
  const end = read.when?.end ?? (start ? new Date(Date.parse(start) + HOUR_MS).toISOString() : null);
  const ready = plain ? text.trim().length > 0 : read.title.length >= 3;

  const save = async (another: boolean) => {
    if (!ready || pending) return;
    const requests: Record<Kind, [string, object]> = {
      tasks: ["/api/tasks", { title: read.title, dueAt: start, priority: read.priority ?? "p3", assigneeId: me }],
      calendar: ["/api/calendar", { title: read.title, startsAt: start, endsAt: end }],
      reminders: ["/api/reminders", { title: read.title, dueAt: start }],
      notes: ["/api/notes", { body: text }],
    };
    const [url, body] = requests[kind];
    const saved = await run(url, { method: "POST", body }, { toast: t(SAVED[kind]) });
    if (!saved) return;
    if (!another) return onClose();
    setText("");
    setIgnore([]);
  };
  const turn = (step: 1 | -1) => setKind(kinds[(kinds.indexOf(kind) + step + kinds.length) % kinds.length]!);

  return (
    <Overlay label={t("qa.title")} onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void save(false);
        }}
      >
        <div className="border-b border-line p-3">
          <Segmented
            label={t("qa.what")}
            value={kind}
            onChange={setKind}
            options={kinds.map((value) => ({
              value,
              title: t(`qa.kind.${value}`),
              label: (
                <span className="inline-flex items-center gap-1.5">
                  <SectionIcon section={value} size={15} /> <span className="max-[420px]:sr-only">{t(`qa.kind.${value}`)}</span>
                </span>
              ),
            }))}
          />
        </div>
        <input
          autoFocus
          value={text}
          maxLength={plain ? 2000 : 240}
          onChange={(event) => {
            setText(event.target.value);
            if (!event.target.value) setIgnore([]);
          }}
          onKeyDown={(event) => {
            // The box has one line, so up and down are free to choose what it becomes.
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              turn(event.key === "ArrowDown" ? 1 : -1);
            } else if (event.key === "Enter" && event.shiftKey) {
              event.preventDefault();
              void save(true);
            }
          }}
          aria-label={t("qa.title")}
          placeholder={t(`qa.hint.${kind}`)}
          className="h-16 w-full bg-transparent px-5 text-[18px] outline-none placeholder:text-faint max-sm:text-[16px]"
        />
        <div className="flex min-h-12 flex-wrap items-center gap-2 px-5 pb-4" aria-live="polite">
          {start ? (
            <span className="quick-chip">
              <Clock3 size={14} aria-hidden />
              {formatDay(dayKey(start, timeZone), locale)}, {formatInZone(start, timeZone, "time")}
              {kind === "calendar" && end ? `–${formatInZone(end, timeZone, "time")}` : null}
              {read.when ? (
                <button type="button" onClick={() => setIgnore([...ignore, "when"])} aria-label={t("qa.notTime")} title={t("qa.notTime")} className="quick-chip-x">
                  <X size={13} />
                </button>
              ) : null}
            </span>
          ) : null}
          {read.priority ? (
            <span className="quick-chip">
              <Flag size={14} aria-hidden /> {t(`tk.pri.${read.priority}`)}
              <button type="button" onClick={() => setIgnore([...ignore, "priority"])} aria-label={t("qa.notPriority")} title={t("qa.notPriority")} className="quick-chip-x">
                <X size={13} />
              </button>
            </span>
          ) : null}
          {!start && !read.priority ? <span className="text-[13px] text-muted">{t(plain ? "qa.noteHelp" : "qa.help")}</span> : null}
        </div>
        <ErrorNote className="mx-5 mb-4">{error}</ErrorNote>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line px-4 py-2.5 text-[13px] text-muted">
          <span className="inline-flex items-center gap-1 pointer-coarse:hidden">
            <Kbd>↑</Kbd> <Kbd>↓</Kbd> {t("qa.turn")}
          </span>
          <span className="inline-flex items-center gap-1 pointer-coarse:hidden">
            <Kbd>Shift</Kbd> <Kbd>Enter</Kbd> {t("qa.another")}
          </span>
          <button type="submit" disabled={!ready || pending} className="btn btn-primary btn-sm ml-auto">
            {t("common.add")} <CornerDownLeft size={14} aria-hidden />
          </button>
        </div>
      </form>
    </Overlay>
  );
}
