import { describe, expect, it } from "vitest";
import { dictionaries } from "@/lib/dictionaries";
import { uzbek } from "@/lib/uzbek";

describe("uzbek", () => {
  it("tells the letters o‘ and g‘ from the separating sign", () => {
    expect(uzbek("O'zbekcha ma'lumot: ro'yxat, yig'ma, Telegram'ga")).toBe("O‘zbekcha ma’lumot: ro‘yxat, yig‘ma, Telegram’ga");
  });

  it("leaves quotes and code alone", () => {
    const code = `echo 'ok' "$x"; it's`;
    expect(uzbek(code)).toBe(`echo 'ok' "$x"; it’s`);
    expect(uzbek("awk '{print $1}'")).toBe("awk '{print $1}'");
  });

  it("leaves no plain apostrophe inside a word of the interface", () => {
    expect(Object.entries(dictionaries.uz).filter(([, text]) => /\p{L}'\p{L}/u.test(text))).toEqual([]);
  });
});
