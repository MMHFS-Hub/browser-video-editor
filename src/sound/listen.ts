import type { Sound } from "./mix";
import { RATE } from "./resample";

/** So many bars per second for the drawing on the timeline. */
export const BARS = 100;

export function barsOf({ left, right }: Sound): Uint8Array {
  const step = RATE / BARS;
  const bars = new Uint8Array(Math.ceil(left.length / step));
  for (let i = 0; i < bars.length; i++) {
    let most = 0;
    const end = Math.min(left.length, (i + 1) * step);
    for (let k = i * step; k < end; k++) {
      most = Math.max(most, Math.abs(left[k]), Math.abs(right[k]));
    }
    bars[i] = Math.round((most / 32768) * 255);
  }
  return bars;
}

const WINDOW = 0.02;

/** The loudness of every 20 milliseconds, in decibels. */
export function loudness({ left, right }: Sound, from: number, to: number) {
  const size = RATE * WINDOW;
  const first = Math.max(0, Math.round(from * RATE));
  const last = Math.min(left.length, Math.round(to * RATE));
  const list: number[] = [];
  for (let at = first; at + size <= last; at += size) {
    let sum = 0;
    for (let k = at; k < at + size; k++) sum += left[k] ** 2 + right[k] ** 2;
    list.push(10 * Math.log10(sum / (2 * size) / 32768 ** 2 + 1e-9));
  }
  return list;
}

/**
 * Finds where somebody speaks, and returns those parts in seconds of the file.
 * What counts as quiet depends on the recording: a third of the way from its
 * quietest to its loudest moments.
 */
export function spokenParts(
  sound: Sound,
  from: number,
  to: number,
  { pause = 0.5, margin = 0.12 } = {},
): [number, number][] {
  const list = loudness(sound, from, to);
  if (!list.length) return [];
  const sorted = [...list].sort((a, b) => a - b);
  const low = sorted[Math.floor(sorted.length * 0.1)];
  const high = sorted[Math.floor(sorted.length * 0.95)];
  // The same loudness all the time: nothing to cut.
  if (high - low < 9) return [[from, to]];
  const line = low + (high - low) * 0.34;

  const parts: [number, number][] = [];
  let open = -1;
  list.forEach((value, i) => {
    if (value >= line && open < 0) open = i;
    if ((value < line || i === list.length - 1) && open >= 0) {
      parts.push([from + open * WINDOW, from + (i + (value >= line ? 1 : 0)) * WINDOW]);
      open = -1;
    }
  });
  // A click is not a word.
  const words = parts.filter(([a, b]) => b - a >= 0.06);
  const joined: [number, number][] = [];
  for (const [a, b] of words) {
    const last = joined.at(-1);
    if (last && a - last[1] < pause) last[1] = b;
    else joined.push([a, b]);
  }
  return joined.map(([a, b]) => [Math.max(from, a - margin), Math.min(to, b + margin)]);
}
