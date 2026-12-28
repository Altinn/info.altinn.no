import { DurableObject } from "cloudflare:workers";
import { type HourlyWindow, takeFromHourlyWindow } from "./hourlyQuota";

const WINDOW_KEY = "window";

// One instance for the whole environment, so changing IP addresses doesn't get past the limit. It handles one call at
// a time, so two posts can't both take the hour's last email.
export class ContactFormQuota extends DurableObject {
  async take(limit: number): Promise<boolean> {
    const stored = await this.ctx.storage.get<HourlyWindow>(WINDOW_KEY);
    const next = takeFromHourlyWindow(stored, limit, Date.now());
    if (!next) {
      return false;
    }
    await this.ctx.storage.put(WINDOW_KEY, next);
    return true;
  }
}
