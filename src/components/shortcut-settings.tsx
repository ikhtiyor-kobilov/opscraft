"use client";

import { useEffect, useState } from "react";
import { RotateCcw, X } from "lucide-react";
import { ErrorNote } from "@/components/form";
import { useI18n } from "@/components/i18n-provider";
import { usePreference } from "@/components/preference-forms";
import { KeyCaps, useChooseKeys, useKnownShortcuts } from "@/components/shortcuts";
import type { Preferences } from "@/lib/preferences";
import { SHORTCUTS, SHORTCUT_GROUPS, SHORTCUT_IDS, bindingsOf, comboKeys, comboOf, isCombo, isReserved, type ShortcutChoice, type ShortcutId } from "@/lib/shortcuts";
import { cn } from "@/lib/utils";

/** Waits for the next keys and keeps them from doing anything else meanwhile. */
function Recorder({ onKeys, onCancel }: { onKeys: (combo: string) => void; onCancel: () => void }) {
  const { t } = useI18n();
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // Tab leaves the row as it leaves any other control.
      if (event.code === "Tab") return onCancel();
      event.preventDefault();
      event.stopPropagation();
      if (event.repeat) return;
      if (event.code === "Escape") return onCancel();
      const combo = comboOf(event);
      if (combo) onKeys(combo);
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("pointerdown", onCancel);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("pointerdown", onCancel);
    };
  }, [onKeys, onCancel]);
  return (
    <span role="status" className="rounded-control border border-accent px-3 py-1.5 text-[13px] font-medium">
      {t("key.press")}
    </span>
  );
}

type Problem = { id: ShortcutId; combo: string; /** Who has these keys now; without it nobody may have them. */ holder?: ShortcutId };

export function ShortcutSettings({ preferences }: { preferences: Preferences }) {
  const { t } = useI18n();
  const known = useKnownShortcuts();
  const { value, save, pending, error } = usePreference(preferences);
  const [recording, setRecording] = useState<ShortcutId | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const chosen = value.shortcuts;
  const bindings = bindingsOf(chosen);
  const choose = useChooseKeys();

  const keep = async (next: ShortcutChoice) => {
    choose(next);
    if (!(await save({ shortcuts: next }))) choose(chosen);
  };
  const assign = (id: ShortcutId, combo: string | null, holder?: ShortcutId) => {
    const next = { ...chosen, [id]: combo };
    // Its own default is not a choice: a later version may change it.
    if (combo === SHORTCUTS[id].combo) delete next[id];
    if (holder) next[holder] = null;
    setProblem(null);
    void keep(next);
  };
  const record = (id: ShortcutId, combo: string) => {
    setRecording(null);
    if (!isCombo(combo) || isReserved(combo)) return setProblem({ id, combo });
    const holder = SHORTCUT_IDS.find((other) => other !== id && bindings[other] === combo);
    if (holder) return setProblem({ id, combo, holder });
    assign(id, combo);
  };
  const reset = (id: ShortcutId) => {
    const { combo } = SHORTCUTS[id];
    const holder = SHORTCUT_IDS.find((other) => other !== id && bindings[other] === combo);
    if (holder) setProblem({ id, combo, holder });
    else assign(id, combo);
  };

  return (
    <div className="space-y-6 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-[62ch] text-[14px] text-muted">{t("key.rule")}</p>
        <button type="button" disabled={pending || Object.keys(chosen).length === 0} onClick={() => void keep({})} className="btn btn-ghost btn-sm">
          <RotateCcw size={14} /> {t("key.resetAll")}
        </button>
      </div>
      <ErrorNote>{error}</ErrorNote>
      {SHORTCUT_GROUPS.map((group) => (
        <section key={group}>
          <h3 className="label mb-1.5">{t(`key.group.${group}`)}</h3>
          <ul className="divide-y divide-line border-y border-line">
            {known
              .filter((id) => SHORTCUTS[id].group === group)
              .map((id) => {
                const { label, combo } = SHORTCUTS[id];
                const own = bindings[id];
                return (
                  <li key={id} className="flex min-h-12 flex-wrap items-center gap-x-3 gap-y-2 py-1.5">
                    <span className="min-w-0 flex-1 basis-28 text-[14px]">{t(label)}</span>
                    {recording === id ? (
                      <Recorder onKeys={(next) => record(id, next)} onCancel={() => setRecording(null)} />
                    ) : (
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() => {
                          setProblem(null);
                          setRecording(id);
                        }}
                        aria-label={`${t(label)}: ${own ? comboKeys(own).join(" ") : t("key.none")}. ${t("key.change")}`}
                        title={t("key.change")}
                        className={cn("btn btn-ghost btn-sm min-w-24", own !== combo && "border-accent!")}
                      >
                        {own ? <KeyCaps keys={comboKeys(own)} className="flex!" /> : <span className="text-muted">{t("key.none")}</span>}
                      </button>
                    )}
                    <span className="flex w-[70px] justify-end">
                      {own !== combo ? (
                        <button type="button" disabled={pending} onClick={() => reset(id)} title={t("key.reset")} aria-label={`${t(label)}: ${t("key.reset")}`} className="tool">
                          <RotateCcw size={14} />
                        </button>
                      ) : null}
                      {own ? (
                        <button type="button" disabled={pending} onClick={() => assign(id, null)} title={t("key.clear")} aria-label={`${t(label)}: ${t("key.clear")}`} className="tool">
                          <X size={15} />
                        </button>
                      ) : null}
                    </span>
                    {problem?.id === id ? (
                      <div role="alert" className="notice flex w-full flex-wrap items-center gap-3">
                        <KeyCaps keys={comboKeys(problem.combo)} className="flex!" />
                        <span className="mr-auto">{problem.holder ? t("key.taken", { name: t(SHORTCUTS[problem.holder].label) }) : t("key.reserved")}</span>
                        {problem.holder ? (
                          <button type="button" autoFocus onClick={() => assign(id, problem.combo, problem.holder)} className="btn btn-primary btn-sm">
                            {t("key.replace")}
                          </button>
                        ) : null}
                        <button type="button" onClick={() => setProblem(null)} className="btn btn-ghost btn-sm">
                          {t("common.cancel")}
                        </button>
                      </div>
                    ) : null}
                  </li>
                );
              })}
          </ul>
        </section>
      ))}
    </div>
  );
}
