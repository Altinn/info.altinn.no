/**
 * Runs tasks one after another. When `maxWaiting` tasks already wait behind the running one, a new task is not run,
 * and the result is undefined.
 */
export function oneAtATime(maxWaiting: number) {
  let queued = 0;
  let tail: Promise<void> = Promise.resolve();

  return async <T>(task: () => Promise<T>): Promise<T | undefined> => {
    if (queued > maxWaiting) {
      return undefined;
    }
    queued++;
    const previous = tail;
    let release = () => {};
    tail = new Promise((resolve) => {
      release = resolve;
    });
    try {
      await previous;
      return await task();
    } finally {
      queued--;
      release();
    }
  };
}
