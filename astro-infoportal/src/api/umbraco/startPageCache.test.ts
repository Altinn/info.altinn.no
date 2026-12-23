import { describe, expect, it, vi } from "vitest";
import {
  getCachedStartPage,
  purgeCachedStartPages,
  type StartPageCacheDeps,
  type StartPageStore,
} from "./startPageCache";

const HOUR = 60 * 60 * 1000;

function fakeStore(entries: Record<string, unknown> = {}) {
  const data = new Map(
    Object.entries(entries).map(([key, value]) => [key, JSON.stringify(value)]),
  );
  const store: StartPageStore & { data: Map<string, string> } = {
    data,
    get: vi.fn(async (key: string) =>
      data.has(key) ? JSON.parse(data.get(key) as string) : null,
    ),
    put: vi.fn(async (key: string, value: string) => {
      data.set(key, value);
    }),
    delete: vi.fn(async (key: string) => {
      data.delete(key);
    }),
  };
  return store;
}

function deps(kv: StartPageStore | undefined, now = 10 * HOUR) {
  const deferred: Promise<unknown>[] = [];
  const result: StartPageCacheDeps = {
    kv,
    now: () => now,
    defer: (work) => deferred.push(work),
  };
  return { ...result, settle: () => Promise.all(deferred) };
}

const umbracoPage = { properties: { address1: "From Umbraco" } };
const cachedPage = { properties: { address1: "From KV" } };

describe("getCachedStartPage", () => {
  it("serves a fresh copy from KV without asking Umbraco", async () => {
    const kv = fakeStore({
      "start-page:nn": { fetchedAt: 10 * HOUR - 1000, startPage: cachedPage },
    });
    const fetchFromUmbraco = vi.fn();

    await expect(
      getCachedStartPage("nn", fetchFromUmbraco, deps(kv)),
    ).resolves.toEqual(cachedPage);
    expect(fetchFromUmbraco).not.toHaveBeenCalled();
  });

  it("fetches from Umbraco and stores the copy when KV has none", async () => {
    const kv = fakeStore();
    const d = deps(kv);

    await expect(
      getCachedStartPage("nb", async () => umbracoPage, d),
    ).resolves.toEqual(umbracoPage);
    await d.settle();

    expect(JSON.parse(kv.data.get("start-page:nb") as string)).toEqual({
      fetchedAt: 10 * HOUR,
      startPage: umbracoPage,
    });
  });

  it("refreshes a copy that is more than an hour old", async () => {
    const kv = fakeStore({
      "start-page:en": { fetchedAt: 8 * HOUR, startPage: cachedPage },
    });

    await expect(
      getCachedStartPage("en", async () => umbracoPage, deps(kv)),
    ).resolves.toEqual(umbracoPage);
  });

  it("serves an old copy when Umbraco fails", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const kv = fakeStore({
      "start-page:nb": { fetchedAt: 0, startPage: cachedPage },
    });
    const failing = async () => {
      throw new Error("Umbraco is down");
    };

    await expect(getCachedStartPage("nb", failing, deps(kv))).resolves.toEqual(
      cachedPage,
    );
    await expect(
      getCachedStartPage("nb", async () => null, deps(kv)),
    ).resolves.toEqual(cachedPage);
  });

  it("passes the Umbraco error on when KV has no copy", async () => {
    const failing = async () => {
      throw new Error("Umbraco is down");
    };

    await expect(
      getCachedStartPage("nb", failing, deps(fakeStore())),
    ).rejects.toThrow("Umbraco is down");
  });

  it("asks Umbraco directly without a KV binding or for an unknown locale", async () => {
    const kv = fakeStore();

    await expect(
      getCachedStartPage("nb", async () => umbracoPage, deps(undefined)),
    ).resolves.toEqual(umbracoPage);
    await expect(
      getCachedStartPage("de", async () => umbracoPage, deps(kv)),
    ).resolves.toEqual(umbracoPage);
    expect(kv.get).not.toHaveBeenCalled();
  });

  it("falls back to Umbraco when KV cannot be read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const kv = fakeStore();
    kv.get = vi.fn().mockRejectedValue(new Error("KV unavailable"));

    await expect(
      getCachedStartPage("nb", async () => umbracoPage, deps(kv)),
    ).resolves.toEqual(umbracoPage);
  });
});

describe("purgeCachedStartPages", () => {
  it("deletes the copy of every locale", async () => {
    const kv = fakeStore({
      "start-page:nb": { fetchedAt: 0, startPage: cachedPage },
      "start-page:nn": { fetchedAt: 0, startPage: cachedPage },
      "start-page:en": { fetchedAt: 0, startPage: cachedPage },
    });

    await purgeCachedStartPages(kv);

    expect(kv.data.size).toBe(0);
  });
});
