import { describe, expect, it } from "vitest";
import { takeFromHourlyWindow } from "./hourlyQuota";

const hour = 60 * 60 * 1000;
const tenPast = Date.UTC(2026, 11, 23, 10, 10);

describe("takeFromHourlyWindow", () => {
  it("counts the first email of an hour", () => {
    expect(takeFromHourlyWindow(undefined, 100, tenPast)).toEqual({
      hour: Math.floor(tenPast / hour),
      count: 1,
    });
  });

  it("refuses an email once the hour has reached the limit", () => {
    let window = takeFromHourlyWindow(undefined, 3, tenPast);
    window = takeFromHourlyWindow(window ?? undefined, 3, tenPast + 1000);
    window = takeFromHourlyWindow(window ?? undefined, 3, tenPast + 2000);

    expect(window?.count).toBe(3);
    expect(
      takeFromHourlyWindow(window ?? undefined, 3, tenPast + 3000),
    ).toBeNull();
  });

  it("starts counting again in the next hour", () => {
    const full = { hour: Math.floor(tenPast / hour), count: 100 };

    expect(takeFromHourlyWindow(full, 100, tenPast + hour)?.count).toBe(1);
  });

  it("allows nothing with a limit of 0", () => {
    expect(takeFromHourlyWindow(undefined, 0, tenPast)).toBeNull();
  });
});
