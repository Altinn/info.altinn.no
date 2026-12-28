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
  it("starts a task only when the one before it has finished", async () => {
    const run = oneAtATime(5);
    const first = deferred();
    const started: string[] = [];

    const a = run(async () => {
      started.push("a");
      await first.promise;
      return "a";
    });
    const b = run(async () => {
      started.push("b");
      return "b";
    });
    await Promise.resolve();
    await Promise.resolve();
    expect(started).toEqual(["a"]);

    first.resolve();

    expect(await Promise.all([a, b])).toEqual(["a", "b"]);
    expect(started).toEqual(["a", "b"]);
  });

  it("does not run a task when the queue is full, and takes new ones once it drains", async () => {
    const run = oneAtATime(1);
    const first = deferred();
    const running = run(() => first.promise);
    const waiting = run(async () => "waited");

    expect(await run(async () => "refused")).toBeUndefined();

    first.resolve();
    await running;
    expect(await waiting).toBe("waited");
    expect(await run(async () => "later")).toBe("later");
  });

  it("goes on with the next task when one fails", async () => {
    const run = oneAtATime(5);

    const failed = run(async () => {
      throw new Error("failed");
    });
    const next = run(async () => "next");

    await expect(failed).rejects.toThrow("failed");
    expect(await next).toBe("next");
  });
});
