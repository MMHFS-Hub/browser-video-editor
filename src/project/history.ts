/** Undo and redo. Steps with the same name in a row count as one. */
export type History<T> = {
  past: T[];
  now: T;
  future: T[];
  /** What is being dragged at the moment. */
  step: string | null;
};

const MOST = 200;

export const begin = <T>(now: T): History<T> => ({ past: [], now, future: [], step: null });

export function write<T>(history: History<T>, next: T, step: string | null = null): History<T> {
  if (next === history.now) return history;
  if (step && step === history.step) return { ...history, now: next, future: [] };
  return { past: [...history.past, history.now].slice(-MOST), now: next, future: [], step };
}

/** Ends a drag, so that the next one is a step of its own. */
export const settle = <T>(history: History<T>): History<T> =>
  history.step ? { ...history, step: null } : history;

export function undo<T>(history: History<T>): History<T> {
  const last = history.past.at(-1);
  if (last === undefined) return history;
  return {
    past: history.past.slice(0, -1),
    now: last,
    future: [history.now, ...history.future],
    step: null,
  };
}

export function redo<T>(history: History<T>): History<T> {
  const [next, ...future] = history.future;
  if (next === undefined) return history;
  return { past: [...history.past, history.now], now: next, future, step: null };
}
