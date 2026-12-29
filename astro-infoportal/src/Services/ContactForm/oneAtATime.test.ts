import { describe, expect, it } from "vitest";
import { oneAtATime } from "./oneAtATime";

function deferred() {
  let resolve = () => {};
  const promise = new Promise<void>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

describe("oneAtATime", () => {
  it("refuses a task while another runs, and runs the next once it has finished", async () => {
    const run = oneAtATime(60_000);
    const first = deferred();
    const running = run(async () => {
      await first.promise;
      return "first";
    });

    expect(await run(async () => "refused")).toBeUndefined();

    first.resolve();
    expect(await running).toBe("first");
    expect(await run(async () => "next")).toBe("next");
  });

  it("frees the slot of a task that never finishes once it has run for maxMs", async () => {
    let time = 0;
    const run = oneAtATime(60_000, () => time);
    void run(() => new Promise<never>(() => {}));

    time = 59_999;
    expect(await run(async () => "too early")).toBeUndefined();
    time = 60_000;
    expect(await run(async () => "after")).toBe("after");
  });

  it("does not let a task that ran too long free the slot of the one that took it over", async () => {
    let time = 0;
    const run = oneAtATime(60_000, () => time);
    const slow = deferred();
    const slowTask = run(() => slow.promise);
    time = 60_000;
    const next = deferred();
    const nextTask = run(() => next.promise);

    slow.resolve();
    await slowTask;

    expect(await run(async () => "refused")).toBeUndefined();
    next.resolve();
    await nextTask;
  });

  it("frees the slot when a task fails", async () => {
    const run = oneAtATime(60_000);

    await expect(
      run(async () => {
        throw new Error("failed");
      }),
    ).rejects.toThrow("failed");
    expect(await run(async () => "next")).toBe("next");
  });
});
