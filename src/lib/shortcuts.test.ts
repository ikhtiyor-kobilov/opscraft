import { describe, expect, it } from "vitest";
import { SHORTCUTS, SHORTCUT_IDS, bindingsOf, comboKeys, comboOf, isCombo, isReserved, readShortcuts } from "@/lib/shortcuts";

const press = (code: string, held: Partial<Record<"ctrlKey" | "metaKey" | "altKey" | "shiftKey", boolean>> = {}) => comboOf({ code, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...held });

describe("shortcuts", () => {
  it("starts with valid keys, none of them used twice or taken by the browser", () => {
    const combos = SHORTCUT_IDS.map((id) => SHORTCUTS[id].combo);
    expect(combos.filter((combo) => !isCombo(combo) || isReserved(combo))).toEqual([]);
    expect(new Set(combos).size).toBe(combos.length);
  });

  it("reads what is held down by the place of the key", () => {
    expect(press("KeyK", { ctrlKey: true })).toBe("Mod+KeyK");
    expect(press("KeyK", { metaKey: true })).toBe("Mod+KeyK");
    expect(press("Slash", { shiftKey: true, altKey: true })).toBe("Alt+Shift+Slash");
    expect(press("ShiftLeft", { shiftKey: true })).toBeNull();
    expect(comboKeys("Mod+Shift+KeyK")).toEqual(["Ctrl", "Shift", "K"]);
    expect(comboKeys("Mod+Slash", true)).toEqual(["⌘", "/"]);
  });

  it("leaves the keys of forms and dialogs alone", () => {
    expect(["Tab", "Enter", "Space", "Escape", "Mod+Enter", "KeyTT", "Shift+Mod+KeyA"].filter(isCombo)).toEqual([]);
  });

  it("frees a default key that a person has given to something else", () => {
    const bindings = bindingsOf({ quick: "KeyT", help: null });
    expect(bindings.quick).toBe("KeyT");
    expect(bindings["new.tasks"]).toBeNull();
    expect(bindings.help).toBeNull();
    expect(bindings.search).toBe("Mod+KeyK");
  });

  it("survives values of another version", () => {
    expect(readShortcuts({ quick: "KeyX", help: null, launch: "KeyL", search: "Ctrl+K", find: 7 })).toEqual({ quick: "KeyX", help: null });
    expect(readShortcuts(null)).toEqual({});
  });
});
