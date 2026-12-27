import { describe, expect, it } from "vitest";
import { parseQuick } from "@/lib/quick";

// Sunday, 27 December 2026, 11:30 in Tashkent.
const now = new Date("2026-12-27T06:30:00Z");
const read = (text: string, more: Partial<Parameters<typeof parseQuick>[1]> = {}) => {
  const { title, when, priority } = parseQuick(text, { now, timeZone: "Asia/Tashkent", clock: "09:00", ...more });
  return [title, when?.start.slice(0, 16) ?? null, priority];
};

describe("quick add", () => {
  it("reads the same line in three languages", () => {
    expect(read("Sertifikatni yangilash ertaga 15:00 p1")).toEqual(["Sertifikatni yangilash", "2026-12-28T10:00", "p1"]);
    expect(read("Renew the certificate tomorrow at 15:00 !1")).toEqual(["Renew the certificate", "2026-12-28T10:00", "p1"]);
    expect(read("Обновить сертификат завтра в 15:00 !p1")).toEqual(["Обновить сертификат", "2026-12-28T10:00", "p1"]);
  });

  it("counts from now", () => {
    expect(read("Diskni tekshirish 30 daqiqadan keyin")).toEqual(["Diskni tekshirish", "2026-12-27T07:00", null]);
    expect(read("check the disk +2h")).toEqual(["check the disk", "2026-12-27T08:30", null]);
    expect(read("проверить бэкап через 3 дня")).toEqual(["проверить бэкап", "2026-12-30T04:00", null]);
  });

  it("knows weekdays and dates, and takes the next one", () => {
    expect(read("Reliz juma kuni 22:00")).toEqual(["Reliz", "2027-01-01T17:00", null]);
    expect(read("Hisobot yakshanba")).toEqual(["Hisobot", "2027-01-03T04:00", null]);
    expect(read("Litsenziya 15.01")).toEqual(["Litsenziya", "2027-01-15T04:00", null]);
    expect(read("Audit 2027-02-03 10:00")).toEqual(["Audit", "2027-02-03T05:00", null]);
  });

  it("takes an hour that is over today for tomorrow, and today in the evening for before midnight", () => {
    expect(read("Zaxira 09:00")).toEqual(["Zaxira", "2026-12-28T04:00", null]);
    expect(read("Zaxira 18:00")).toEqual(["Zaxira", "2026-12-27T13:00", null]);
    expect(read("Zaxira bugun")).toEqual(["Zaxira", "2026-12-27T18:59", null]);
  });

  it("reads a window, also one that ends after midnight", () => {
    expect(parseQuick("DB migratsiya ertaga 23:00-01:30", { now, timeZone: "Asia/Tashkent", clock: "09:00" }).when).toEqual({ start: "2026-12-28T18:00:00.000Z", end: "2026-12-28T20:30:00.000Z" });
  });

  it("leaves addresses, versions and impossible dates in the title", () => {
    for (const text of ["10.0.0.1:22 yopilsin", "nginx v1.26.12 ga o'tish", "localhost:8080 javob bermayapti", "Server 30 daqiqa ishlamadi", "31.02 xatosi", "10.12.0.5 serveri", "grep p12 fayl"]) expect(read(text)).toEqual([text, null, null]);
  });

  it("puts back what a person says was not a time", () => {
    expect(read("PostgreSQL 17.10 p2", { ignore: ["when"] })).toEqual(["PostgreSQL 17.10", null, "p2"]);
  });
});
