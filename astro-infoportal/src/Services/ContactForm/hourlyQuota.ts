export const HOUR_MS = 60 * 60 * 1000;

export interface HourlyWindow {
  hour: number;
  count: number;
}

/**
 * Counts one email against the clock hour `now` falls in. Returns the window to store, or null when the hour
 * already has `limit` emails.
 */
export function takeFromHourlyWindow(
  stored: HourlyWindow | undefined,
  limit: number,
  now: number,
): HourlyWindow | null {
  const hour = Math.floor(now / HOUR_MS);
  const count = stored?.hour === hour ? stored.count : 0;
  return count < limit ? { hour, count: count + 1 } : null;
}
