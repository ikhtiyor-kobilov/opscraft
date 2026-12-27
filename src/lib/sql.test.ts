import { describe, expect, it } from "vitest";
import { like, oneOf } from "@/lib/sql";

describe("like", () => {
  it("takes wildcards literally", () => {
    expect(like(" 100%_a\\b ")).toBe("%100\\%\\_a\\\\b%");
  });

  it("lets every kind of apostrophe match every other", () => {
    const typed = ["ro'yxat", "ro‘yxat", "ro’yxat", "roʻyxat", "roʼyxat", "ro`yxat"];
    expect(new Set(typed.map(like))).toEqual(new Set(["%ro_yxat%"]));
  });
});

it("oneOf drops unknown values", () => {
  expect(oneOf("done", ["todo", "done"])).toBe("done");
  expect(oneOf("x", ["todo", "done"])).toBeUndefined();
});
