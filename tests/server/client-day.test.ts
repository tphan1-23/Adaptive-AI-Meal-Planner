import { describe, expect, it } from "vitest";
import { acceptClientDay, mondayOf, todayIso, withClientDay } from "@/server/planning/week";

// Sunday 29 Nov 2026, 6:24 pm in US Central is already Monday in UTC.
const sundayEvening = new Date("2026-11-30T00:24:00Z");

describe("acceptClientDay", () => {
  it("takes the user's date when it is within a day of UTC", () => {
    expect(acceptClientDay("2026-11-29", sundayEvening)).toBe("2026-11-29");
    expect(acceptClientDay("2026-11-30", sundayEvening)).toBe("2026-11-30");
    expect(acceptClientDay("2026-12-01", sundayEvening)).toBe("2026-12-01");
  });
  it("ignores dates that no time zone could be on, and junk", () => {
    expect(acceptClientDay("2026-11-27", sundayEvening)).toBeNull();
    expect(acceptClientDay("2026-12-02", sundayEvening)).toBeNull();
    expect(acceptClientDay("2026-02-31", sundayEvening)).toBeNull();
    expect(acceptClientDay("yesterday", sundayEvening)).toBeNull();
    expect(acceptClientDay(null, sundayEvening)).toBeNull();
  });
});

describe("withClientDay", () => {
  const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
  const utc = new Date().toISOString().slice(0, 10);

  it("makes today the user's date, including across await, and only inside the call", async () => {
    const seen = await withClientDay(yesterday, async () => {
      await new Promise((r) => setTimeout(r, 1));
      return todayIso();
    });
    expect(seen).toBe(yesterday);
    expect(todayIso()).toBe(utc);
  });
  it("keeps two requests apart", async () => {
    const later = () => new Promise<string>((r) => setTimeout(() => r(todayIso()), 5));
    const [a, b] = await Promise.all([withClientDay(yesterday, later), withClientDay(utc, later)]);
    expect([a, b]).toEqual([yesterday, utc]);
  });
  it("keeps Sunday evening in the week that is ending", () => {
    expect(mondayOf("2026-11-29")).toBe("2026-11-23");
    expect(mondayOf("2026-11-30")).toBe("2026-11-30");
  });
});
