import { DurableObject } from "cloudflare:workers";
import { type HourlyWindow, takeFromHourlyWindow } from "./hourlyQuota";

const WINDOW_KEY = "window";

/**
 * The number of contact form emails an environment may send in an hour, counted in one instance for the whole
 * environment, so an attack from changing IP addresses cannot get past it. A Durable Object handles one call at a
 * time, so two posts can't both take the last email of the hour.
 */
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
