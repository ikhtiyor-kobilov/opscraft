"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { Check, Loader2, Pencil, RotateCcw, Trash2 } from "lucide-react";
import { ActionButton, DateTimeInput, ErrorNote, Field, Sheet, SheetForm, useAction } from "@/components/form";
import { useI18n } from "@/components/i18n-provider";
import { Time } from "@/components/time";
import { changedFields } from "@/lib/client";
import type { listReminders } from "@/lib/queries";
import { dayKey, localInputToIso, startOfLocalDay } from "@/lib/time";
import { cn } from "@/lib/utils";

const PRESETS = [15, 60, 240];

/** One press for the times people ask for most. */
function WhenPresets({ onPick }: { onPick: (iso: string) => void }) {
  const { t, timeZone } = useI18n();
  return (
    <div className="flex flex-wrap gap-1.5">
      {PRESETS.map((minutes) => (
        <button key={minutes} type="button" className="btn btn-ghost btn-sm" onClick={() => onPick(new Date(Date.now() + minutes * 60_000).toISOString())}>
          {t(minutes < 60 ? "rem.inMinutes" : "rem.inHours", { count: minutes < 60 ? minutes : minutes / 60 })}
        </button>
      ))}
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => onPick(localInputToIso(`${dayKey(startOfLocalDay(new Date(), timeZone, 1), timeZone)}T09:00`, timeZone)!)}>
        {t("rem.tomorrow")}
      </button>
    </div>
  );
}

export function NewReminder({ telegramReady }: { telegramReady: boolean }) {
  const { t } = useI18n();
  const { run, pending, error } = useAction();
  // "New reminder" in the menu leads here with ?new=1, and this is the form.
  const asked = useSearchParams().has("new");
  const [form, setForm] = useState({ title: "", notes: "", dueAt: null as string | null, channelId: telegramReady ? "telegram" : "app" });
  const set = (patch: Partial<typeof form>) => setForm((current) => ({ ...current, ...patch }));
  return (
    <form
      className="panel space-y-3 p-4"
      onSubmit={(event) => {
        event.preventDefault();
        void run("/api/reminders", { method: "POST", body: form }, { toast: t("rem.saved"), then: () => set({ title: "", notes: "", dueAt: null }) });
      }}
    >
      <div className="flex flex-wrap items-end gap-3">
        <Field label={t("rem.field.title")} className="min-w-0 flex-1 basis-72">
          <input key={String(asked)} autoFocus={asked} required minLength={3} maxLength={200} className="input" placeholder={t("rem.field.titleHint")} value={form.title} onChange={(event) => set({ title: event.target.value })} />
        </Field>
        <Field label={t("rem.field.dueAt")} className="w-56 max-sm:w-full">
          <DateTimeInput required value={form.dueAt} onChange={(dueAt) => set({ dueAt })} />
        </Field>
      </div>
      <WhenPresets onPick={(dueAt) => set({ dueAt })} />
      <details>
        <summary className="w-fit py-1 text-[14px] text-muted hover:text-ink">{t("rem.more")}</summary>
        <div className="mt-2 flex flex-wrap items-start gap-3">
          <Field label={t("rem.field.notes")} className="min-w-0 flex-1 basis-72">
            <textarea rows={2} maxLength={1000} className="input" value={form.notes} onChange={(event) => set({ notes: event.target.value })} />
          </Field>
          <Field label={t("rem.field.channel")} className="w-56 max-sm:w-full">
            <select className="input" value={form.channelId} onChange={(event) => set({ channelId: event.target.value })}>
              <option value="app">{t("rem.channel.app")}</option>
              <option value="telegram" disabled={!telegramReady}>
                {t("rem.channel.telegram")}
              </option>
            </select>
          </Field>
        </div>
      </details>
      <ErrorNote>{error}</ErrorNote>
      <button type="submit" disabled={pending} className="btn btn-primary">
        {pending ? <Loader2 size={15} className="animate-spin" /> : null} {t("rem.set")}
      </button>
    </form>
  );
}

type Reminder = Awaited<ReturnType<typeof listReminders>>["open"]["rows"][number];

/** Also used by the calendar, which knows less about a reminder than this page does. */
export function EditReminder({ reminder, onDone }: { reminder: Pick<Reminder, "id" | "title" | "notes" | "dueAt" | "snoozedUntil">; onDone: () => void }) {
  const { t } = useI18n();
  const { run, pending, error } = useAction();
  const [form, setForm] = useState({ title: reminder.title, notes: reminder.notes ?? "", dueAt: new Date(reminder.snoozedUntil ?? reminder.dueAt).toISOString() as string | null });
  const [opened] = useState(form);
  const set = (patch: Partial<typeof form>) => setForm((current) => ({ ...current, ...patch }));
  const save = () => {
    const body = changedFields(form, opened);
    if (Object.keys(body).length === 0) return onDone();
    void run(`/api/reminders/${reminder.id}`, { method: "PATCH", body }, { toast: t("common.saved"), then: onDone });
  };
  return (
    <SheetForm pending={pending} error={error} submit={t("common.save")} onSubmit={save}>
      <Field label={t("rem.field.title")}>
        <input required minLength={3} maxLength={200} className="input" value={form.title} onChange={(event) => set({ title: event.target.value })} />
      </Field>
      <Field label={t("rem.field.dueAt")}>
        <DateTimeInput required value={form.dueAt} onChange={(dueAt) => set({ dueAt })} />
      </Field>
      <WhenPresets onPick={(dueAt) => set({ dueAt })} />
      <Field label={t("rem.field.notes")}>
        <textarea rows={4} maxLength={1000} className="input" value={form.notes} onChange={(event) => set({ notes: event.target.value })} />
      </Field>
    </SheetForm>
  );
}

export function ReminderRow({ reminder, ringing, canManage }: { reminder: Reminder; ringing: boolean; canManage: boolean }) {
  const { t } = useI18n();
  const [editing, setEditing] = useState(false);
  const url = `/api/reminders/${reminder.id}`;
  const due = reminder.snoozedUntil ?? reminder.dueAt;
  return (
    <li className={cn("flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3", ringing && "bg-solar/15")}>
      <div className="w-32">
        <Time value={due} style="relative" className={cn("block text-[14px] font-semibold leading-tight", ringing && "text-danger")} />
        <Time value={due} className="text-[13px] text-muted" />
      </div>
      <div className="min-w-0 flex-1 basis-60">
        <p className="text-[14px] font-medium">{reminder.title}</p>
        {reminder.notes ? <p className="whitespace-pre-line text-[14px] text-muted">{reminder.notes}</p> : null}
        <p className="text-[13px] text-muted">{t(`rem.channel.${reminder.channelId}`)}</p>
      </div>
      {canManage ? (
        <div className="flex flex-wrap items-start gap-1.5">
          <ActionButton url={url} method="PATCH" body={{ done: true }} undo={{ done: false }} toast={t("rem.finished")}>
            <Check size={15} className="text-ok" /> {t("rem.markDone")}
          </ActionButton>
          {[15, 60].map((minutes) => (
            <ActionButton key={minutes} url={url} method="PATCH" body={{ snoozeMinutes: minutes }} toast={t("rem.snoozed")}>
              {t(minutes < 60 ? "rem.plusMinutes" : "rem.plusHours", { count: minutes < 60 ? minutes : minutes / 60 })}
            </ActionButton>
          ))}
          <button type="button" onClick={() => setEditing(true)} title={t("rem.edit")} aria-label={t("rem.edit")} className="btn btn-ghost btn-sm px-2">
            <Pencil size={14} />
          </button>
          <ActionButton url={url} method="DELETE" confirm={t("common.deleteAsk")} title={t("common.delete")} className="btn btn-ghost btn-sm px-2">
            <Trash2 size={14} />
          </ActionButton>
          <Sheet open={editing} onClose={() => setEditing(false)} title={t("rem.edit")}>
            <EditReminder reminder={reminder} onDone={() => setEditing(false)} />
          </Sheet>
        </div>
      ) : null}
    </li>
  );
}

export function ReopenReminder({ id }: { id: number }) {
  const { t } = useI18n();
  return (
    <ActionButton url={`/api/reminders/${id}`} method="PATCH" body={{ done: false }} toast={t("rem.reopened")} title={t("rem.reopen")} className="tool">
      <RotateCcw size={15} />
    </ActionButton>
  );
}
