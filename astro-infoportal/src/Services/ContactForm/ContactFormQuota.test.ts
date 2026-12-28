import { afterEach, describe, expect, it, vi } from "vitest";
import { ContactFormQuota } from "./ContactFormQuota";
import { HOUR_MS } from "./hourlyQuota";

vi.mock("cloudflare:workers", () => ({
  DurableObject: class {
    constructor(
      protected ctx: unknown,
      protected env: unknown,
    ) {}
  },
}));

function quotaWithStorage() {
  const stored = new Map<string, unknown>();
  const storage = {
    get: async (key: string) => stored.get(key),
    put: async (key: string, value: unknown) => {
      stored.set(key, value);
    },
  };
  return new ContactFormQuota({ storage } as any, {} as any);
}

describe("ContactFormQuota", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("gives out the limit's emails in an hour, and none after", async () => {
    const quota = quotaWithStorage();

    expect(await quota.take(2)).toBe(true);
    expect(await quota.take(2)).toBe(true);
    expect(await quota.take(2)).toBe(false);
  });

  it("starts counting again in the next clock hour", async () => {
    vi.useFakeTimers({ now: 10 * HOUR_MS + HOUR_MS - 1 });
    const quota = quotaWithStorage();
    await quota.take(1);
    expect(await quota.take(1)).toBe(false);

    vi.setSystemTime(11 * HOUR_MS);

    expect(await quota.take(1)).toBe(true);
  });

  it("sends nothing when the limit is 0", async () => {
    expect(await quotaWithStorage().take(0)).toBe(false);
  });
});
