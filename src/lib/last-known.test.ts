import { beforeEach, describe, expect, it, vi } from "vitest";

/** A database that answers with `rows`, or not at all. */
const state = vi.hoisted(() => ({ rows: [] as unknown[], down: false }));
vi.mock("@/db", () => {
  const answer = async () => {
    if (state.down) throw new Error("no database");
    return state.rows;
  };
  const query = { from: () => query, where: () => query, limit: () => query, then: (ok: (rows: unknown[]) => unknown, fail: (error: unknown) => unknown) => answer().then(ok, fail) };
  return { db: { select: () => query } };
});

import { getMatrix, hasPermission } from "@/lib/rbac";
import { getSettings } from "@/lib/settings";

/** Access that an administrator has narrowed must not widen while the database is away. */
describe("when the database stops answering", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    state.down = false;
  });

  it("keeps the permissions it read last", async () => {
    state.rows = [{ roleKey: "admin", permissionKey: "team:manage" }];
    await getMatrix();
    expect(hasPermission("editor", "content:write")).toBe(false);
    state.down = true;
    vi.advanceTimersByTime(60_000);
    await getMatrix();
    expect(hasPermission("editor", "content:write")).toBe(false);
    expect(hasPermission("admin", "team:manage")).toBe(true);
  });

  it("keeps the settings it read last", async () => {
    state.rows = [{ value: { workspaceName: "NOC" } }];
    expect((await getSettings(true)).workspaceName).toBe("NOC");
    state.down = true;
    vi.advanceTimersByTime(60_000);
    expect((await getSettings(true)).workspaceName).toBe("NOC");
  });
});
