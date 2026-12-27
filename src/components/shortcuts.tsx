"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { X } from "lucide-react";
import { useConsole } from "@/components/console-context";
import { useI18n } from "@/components/i18n-provider";
import { Overlay } from "@/components/overlay";
import { Kbd } from "@/components/ui";
import type { SectionKey } from "@/lib/sections";
import { SHORTCUTS, SHORTCUT_GROUPS, SHORTCUT_IDS, bindingsOf, comboKeys, comboOf, type Bindings, type ShortcutChoice, type ShortcutId } from "@/lib/shortcuts";
import { cn } from "@/lib/utils";

type Actions = Partial<Record<ShortcutId, () => void>>;
type ShortcutValue = { bindings: Bindings; handlers: Map<ShortcutId, () => void>; mac: boolean; choose: (chosen: ShortcutChoice) => void };
const ShortcutContext = createContext<ShortcutValue | null>(null);

function useShortcutContext() {
  const value = useContext(ShortcutContext);
  if (!value) throw new Error("Shortcuts must be used inside <ShortcutProvider>");
  return value;
}

/** Where a letter is a letter. A ticked box keeps the focus, but nobody types into it. */
const TYPING = "input:not([type=checkbox]), textarea, select, [contenteditable], [role=grid]";

const subscribeNever = () => () => {};
const isMac = () => /Mac|iPhone|iPad/.test(navigator.platform);

/** Listens for keys in one place. What a key does is said by whoever is on the page, through `useShortcuts`. */
export function ShortcutProvider({ chosen: saved, children }: { chosen: ShortcutChoice; children: ReactNode }) {
  // A key just chosen works at once; the next answer from the server has the last word.
  const [seen, setSeen] = useState(saved);
  const [chosen, choose] = useState(saved);
  if (seen !== saved) {
    setSeen(saved);
    choose(saved);
  }
  const [handlers] = useState(() => new Map<ShortcutId, () => void>());
  const mac = useSyncExternalStore(subscribeNever, isMac, () => false);
  const bindings = useMemo(() => bindingsOf(chosen), [chosen]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || event.isComposing) return;
      const combo = comboOf(event);
      const id = combo && SHORTCUT_IDS.find((candidate) => bindings[candidate] === combo);
      const run = id && handlers.get(id);
      if (!run) return;
      // An open form must not lose what was typed; the search lies over it and does no harm.
      if (id !== "search" && document.querySelector("dialog[open]")) return;
      if (!combo.startsWith("Mod+") && (event.target as Element | null)?.closest?.(TYPING)) return;
      event.preventDefault();
      run();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [bindings, handlers]);

  const value = useMemo(() => ({ bindings, handlers, mac, choose }), [bindings, handlers, mac]);
  return <ShortcutContext.Provider value={value}>{children}</ShortcutContext.Provider>;
}

/** Says what the keys do for as long as the component is on the page. */
export function useShortcuts(actions: Actions) {
  const { handlers } = useShortcutContext();
  useEffect(() => {
    const own = Object.entries(actions) as [ShortcutId, () => void][];
    for (const [id, run] of own) handlers.set(id, run);
    return () => {
      for (const [id, run] of own) if (handlers.get(id) === run) handlers.delete(id);
    };
  });
}

export const useChooseKeys = () => useShortcutContext().choose;

/** What to press for something, as printed on the keys. Null when it has no key. */
export function useKeys() {
  const { bindings, mac } = useShortcutContext();
  return useCallback((id: ShortcutId) => (bindings[id] ? comboKeys(bindings[id], mac) : null), [bindings, mac]);
}

/** Hidden where there is no keyboard to press them on. */
export function KeyCaps({ keys, className }: { keys: string[]; className?: string }) {
  return (
    <span className={cn("inline-flex shrink-0 gap-1 pointer-coarse:hidden", className)}>
      {keys.map((key) => (
        <Kbd key={key}>{key}</Kbd>
      ))}
    </span>
  );
}

export function Keys({ id, className }: { id: ShortcutId; className?: string }) {
  const keys = useKeys()(id);
  return keys ? <KeyCaps keys={keys} className={className} /> : null;
}

/** Only what leads somewhere this person may go. */
export function useKnownShortcuts() {
  const { open } = useConsole();
  return SHORTCUT_IDS.filter((id) => {
    const { section } = SHORTCUTS[id] as { section?: SectionKey };
    return !section || open.has(section);
  });
}

/** Keys that belong to a card with the focus on it. They follow the arrows, so they are the same for everybody. */
const CARD_KEYS: [string[], string][] = [
  [["←", "↑", "↓", "→"], "key.card.focus"],
  [["Shift", "←", "→"], "key.card.move"],
  [["Enter"], "key.card.open"],
];

export function ShortcutHelp({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const known = useKnownShortcuts();
  const { bindings, mac } = useShortcutContext();
  const card = (
    <section key="card" className="mb-5 break-inside-avoid">
      <h3 className="label mb-1.5">{t("key.group.card")}</h3>
      <dl className="divide-y divide-line">
        {CARD_KEYS.map(([keys, label]) => (
          <div key={label} className="flex min-h-8 items-center justify-between gap-4 py-1 text-[14px]">
            <dt>{t(label)}</dt>
            <dd>
              <KeyCaps keys={keys} />
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
  return (
    <Overlay label={t("key.help")} onClose={onClose} className="mt-[8vh] w-[min(820px,calc(100vw-24px))]">
      <div className="flex items-center gap-3 border-b border-line py-3 pl-5 pr-3">
        <h2 className="mr-auto text-[16px]">{t("key.help")}</h2>
        <Link href="/settings?tab=shortcuts" onClick={onClose} className="btn btn-ghost btn-sm">
          {t("key.customize")}
        </Link>
        <button type="button" onClick={onClose} aria-label={t("common.close")} className="tool">
          <X size={17} />
        </button>
      </div>
      <div className="max-h-[78vh] gap-x-10 overflow-y-auto p-5 sm:columns-2">
        {/* The card keys close the first column, so the two come out equally long and nothing hides below. */}
        {SHORTCUT_GROUPS.map((group) => [
          <section key={group} className="mb-5 break-inside-avoid">
            <h3 className="label mb-1.5">{t(`key.group.${group}`)}</h3>
            <dl className="divide-y divide-line">
              {known
                .filter((id) => SHORTCUTS[id].group === group)
                .map((id) => (
                  <div key={id} className="flex min-h-8 items-center justify-between gap-4 py-1 text-[14px]">
                    <dt>{t(SHORTCUTS[id].label)}</dt>
                    <dd>{bindings[id] ? <KeyCaps keys={comboKeys(bindings[id], mac)} /> : <span className="text-[13px] text-muted">{t("key.none")}</span>}</dd>
                  </div>
                ))}
            </dl>
          </section>,
          group === "new" ? card : null,
        ])}
      </div>
    </Overlay>
  );
}
