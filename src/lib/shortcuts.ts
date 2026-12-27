import type { SectionKey } from "@/lib/sections";

/**
 * Everything that can be done with a key. Each person may give any of them
 * another key or none. Keys are written by their place on the keyboard
 * ("KeyT"), so they work on a Latin, Uzbek and Russian layout alike.
 *
 * The defaults share one rule: Shift and a letter opens a section, the letter
 * alone makes something new in it.
 */
type Entry = { group: ShortcutGroup; combo: string; /** Dictionary key of the name. */ label: string; section?: SectionKey };

export const SHORTCUT_GROUPS = ["general", "new", "go", "calendar"] as const;
export type ShortcutGroup = (typeof SHORTCUT_GROUPS)[number];

export const SHORTCUTS = {
  quick: { group: "general", combo: "KeyQ", label: "qa.title" },
  search: { group: "general", combo: "Mod+KeyK", label: "key.search" },
  find: { group: "general", combo: "Slash", label: "key.find" },
  help: { group: "general", combo: "Shift+Slash", label: "key.help" },
  notifications: { group: "general", combo: "KeyB", label: "nt.title" },
  sidebar: { group: "general", combo: "BracketLeft", label: "common.toggleSidebar" },
  theme: { group: "general", combo: "BracketRight", label: "key.theme" },

  "new.tasks": { group: "new", combo: "KeyT", label: "tk.new", section: "tasks" },
  "new.calendar": { group: "new", combo: "KeyC", label: "cal.new", section: "calendar" },
  "new.reminders": { group: "new", combo: "KeyE", label: "rem.new", section: "reminders" },
  "new.runbooks": { group: "new", combo: "KeyR", label: "rb.new", section: "runbooks" },
  "new.documents": { group: "new", combo: "KeyH", label: "doc.new", section: "documents" },
  "new.notes": { group: "new", combo: "KeyN", label: "note.new", section: "notes" },
  "new.sheets": { group: "new", combo: "KeyJ", label: "sh.new", section: "sheets" },

  "go.deck": { group: "go", combo: "Shift+KeyD", label: "nav.deck" },
  "go.tasks": { group: "go", combo: "Shift+KeyT", label: "nav.tasks", section: "tasks" },
  "go.calendar": { group: "go", combo: "Shift+KeyC", label: "nav.calendar", section: "calendar" },
  "go.reminders": { group: "go", combo: "Shift+KeyE", label: "nav.reminders", section: "reminders" },
  "go.runbooks": { group: "go", combo: "Shift+KeyR", label: "nav.runbooks", section: "runbooks" },
  "go.documents": { group: "go", combo: "Shift+KeyH", label: "nav.documents", section: "documents" },
  "go.notes": { group: "go", combo: "Shift+KeyN", label: "nav.notes", section: "notes" },
  "go.sheets": { group: "go", combo: "Shift+KeyJ", label: "nav.sheets", section: "sheets" },
  "go.files": { group: "go", combo: "Shift+KeyF", label: "nav.files", section: "files" },
  "go.settings": { group: "go", combo: "Shift+KeyS", label: "nav.settings" },

  "cal.prev": { group: "calendar", combo: "ArrowLeft", label: "cal.prev", section: "calendar" },
  "cal.next": { group: "calendar", combo: "ArrowRight", label: "cal.next", section: "calendar" },
  "cal.today": { group: "calendar", combo: "Digit0", label: "cal.today", section: "calendar" },
  "cal.month": { group: "calendar", combo: "KeyM", label: "cal.view.month", section: "calendar" },
  "cal.week": { group: "calendar", combo: "KeyW", label: "cal.view.week", section: "calendar" },
  "cal.agenda": { group: "calendar", combo: "KeyA", label: "cal.view.agenda", section: "calendar" },
} as const satisfies Record<string, Entry>;

export type ShortcutId = keyof typeof SHORTCUTS;
export const SHORTCUT_IDS = Object.keys(SHORTCUTS) as ShortcutId[];
/** What a person has changed. Null means "no key". */
export type ShortcutChoice = Partial<Record<ShortcutId, string | null>>;
export type Bindings = Record<ShortcutId, string | null>;

const NAMES: Record<string, string> = {
  Slash: "/", Backslash: "\\", Comma: ",", Period: ".", Semicolon: ";", Quote: "'", BracketLeft: "[", BracketRight: "]", Minus: "-", Equal: "=", Backquote: "`",
  ArrowLeft: "←", ArrowRight: "→", ArrowUp: "↑", ArrowDown: "↓", Home: "Home", End: "End", PageUp: "PgUp", PageDown: "PgDn", Insert: "Ins",
};
// Tab, Enter, Space and Escape are missing on purpose: they belong to buttons, forms and dialogs.
const COMBO = new RegExp(`^(Mod\\+)?(Alt\\+)?(Shift\\+)?(Key[A-Z]|Digit\\d|F\\d{1,2}|${Object.keys(NAMES).join("|")})$`);

export const isCombo = (value: unknown): value is string => typeof value === "string" && COMBO.test(value);

/** Keys the browser keeps for itself, and the ones for copying and undoing that nobody should lose. */
const RESERVED = new Set(["Mod+KeyW", "Mod+KeyT", "Mod+KeyN", "Mod+KeyR", "Mod+KeyL", "Mod+KeyC", "Mod+KeyV", "Mod+KeyX", "Mod+KeyA", "Mod+KeyZ", "Mod+Shift+KeyW", "Mod+Shift+KeyT", "Mod+Shift+KeyN", "Alt+F4", "Alt+ArrowLeft", "Alt+ArrowRight", "F5", "F11", "F12"]);
export const isReserved = (combo: string) => RESERVED.has(combo);

type Pressed = Pick<KeyboardEvent, "code" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey">;

/** The keys held down, as they are stored. Null while only Ctrl, Alt or Shift is down. */
export function comboOf({ code, ctrlKey, metaKey, altKey, shiftKey }: Pressed): string | null {
  if (!code || /^(Control|Shift|Alt|Meta|OS)/.test(code)) return null;
  return [ctrlKey || metaKey ? "Mod" : "", altKey ? "Alt" : "", shiftKey ? "Shift" : "", code].filter(Boolean).join("+");
}

/** What is printed on the keys. */
export function comboKeys(combo: string, mac = false): string[] {
  return combo.split("+").map((part) => {
    if (part === "Mod") return mac ? "⌘" : "Ctrl";
    if (part === "Alt") return mac ? "⌥" : "Alt";
    return NAMES[part] ?? part.replace(/^(Key|Digit)/, "");
  });
}

/** The keys in force. A key somebody chose for one thing stops doing what it does by default. */
export function bindingsOf(chosen: ShortcutChoice): Bindings {
  const own = new Set(Object.values(chosen).filter(Boolean));
  return Object.fromEntries(
    SHORTCUT_IDS.map((id) => {
      if (chosen[id] !== undefined) return [id, chosen[id]];
      const { combo } = SHORTCUTS[id];
      return [id, own.has(combo) ? null : combo];
    }),
  ) as Bindings;
}

/** Keeps what this version knows, so one entry from another version does not reset the rest. */
export function readShortcuts(stored: unknown): ShortcutChoice {
  const known = (stored ?? {}) as Record<string, unknown>;
  return Object.fromEntries(SHORTCUT_IDS.filter((id) => known[id] === null || isCombo(known[id])).map((id) => [id, known[id]]));
}
