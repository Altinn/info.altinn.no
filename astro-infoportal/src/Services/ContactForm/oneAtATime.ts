/**
 * Runs one task at a time, and refuses the others: their result is undefined. A task that has run for `maxMs` no
 * longer holds the slot, since the runtime can cancel a request, without running its `finally`, when the client goes
 * away.
 */
export function oneAtATime(maxMs: number, now: () => number = Date.now) {
  let holder: { since: number } | undefined;

  return async <T>(task: () => Promise<T>): Promise<T | undefined> => {
    if (holder && now() - holder.since < maxMs) {
      return undefined;
    }
    const self = { since: now() };
    holder = self;
    try {
      return await task();
    } finally {
      // A task that ran past maxMs must not free the slot of the one that took it over.
      if (holder === self) {
        holder = undefined;
      }
    }
  };
}
