import { describe, expect, it } from "vitest";
import { EMPTY, newClip } from "../src/project/defaults";
import type { Clip, Project } from "../src/project/types";
import { barsOf, spokenParts } from "../src/sound/listen";
import { mix, soft, voicesOf, type Sound } from "../src/sound/mix";
import { RATE, Resampler } from "../src/sound/resample";

const tone = (rate: number, seconds: number, pitch: number, loud = 0.5) =>
  Float32Array.from(
    { length: Math.round(rate * seconds) },
    (_, i) => loud * Math.sin((2 * Math.PI * pitch * i) / rate),
  );
const store = (data: Float32Array): Sound => {
  const side = Int16Array.from(data, (x) => Math.round(x * 32767));
  return { left: side, right: side };
};

describe("changing the rate", () => {
  it.each([44100, 32000, 16000, 96000])("keeps a tone clean, from %i to 48000", (rate) => {
    const input = tone(rate, 1, 1000);
    const tool = new Resampler(rate);
    const out: number[] = [];
    // In pieces of odd sizes, as decoders deliver them.
    for (let at = 0; at < input.length; at += 1021)
      out.push(...tool.push(input.subarray(at, at + 1021)));
    out.push(...tool.end());
    expect(Math.abs(out.length - RATE)).toBeLessThan(40);
    const ideal = tone(RATE, 1, 1000);
    let error = 0;
    for (let i = 200; i < RATE - 200; i++) error = Math.max(error, Math.abs(out[i] - ideal[i]));
    expect(error).toBeLessThan(0.0015);
  });

  it("removes what is too high instead of folding it down", () => {
    const tool = new Resampler(96000);
    const out = tool.push(tone(96000, 0.5, 34000));
    expect(Math.max(...out.subarray(500, 20000))).toBeLessThan(0.002);
  });
});

const sound = store(tone(RATE, 4, 440));
const make = (clips: Partial<Clip>[], off = false): Project => ({
  ...EMPTY,
  tracks: EMPTY.tracks.map((track) => ({ ...track, off })),
  assets: [{ id: "s", name: "s", kind: "sound", length: 4, width: 0, height: 0, sound: true }],
  clips: clips.map((some) =>
    newClip({
      track: "s1",
      start: 0,
      length: 60,
      what: { kind: "media", asset: "s", in: 0, speed: 1 },
      ...some,
    }),
  ),
});
const render = (project: Project, from: number, count: number) =>
  mix(voicesOf(project, new Map([["s", sound]])), from, count)[0];
const peak = (data: Float32Array) => data.reduce((most, x) => Math.max(most, Math.abs(x)), 0);

describe("mixing", () => {
  it("starts and ends exactly with the clip", () => {
    const out = render(make([{ start: 30, length: 30 }]), 0, RATE * 3);
    expect(peak(out.subarray(0, RATE))).toBe(0);
    expect(peak(out.subarray(RATE, RATE * 2))).toBeCloseTo(0.5, 2);
    expect(peak(out.subarray(RATE * 2))).toBe(0);
  });

  it("gives the same samples, whatever the size of the blocks", () => {
    const project = make([
      { fadeIn: 10, fadeOut: 20, what: { kind: "media", asset: "s", in: 0.3, speed: 1.5 } },
    ]);
    const whole = render(project, 0, 20000);
    const parts = [0, 4800, 9600, 14400].flatMap((from) => [...render(project, from, 4800)]);
    expect(parts).toEqual([...whole.subarray(0, 19200)]);
  });

  it("fades and follows the volume", () => {
    const out = render(make([{ fadeIn: 30, volume: 0.5 }]), 0, RATE * 2);
    expect(peak(out.subarray(0, 480))).toBeLessThan(0.01);
    expect(peak(out.subarray(RATE, RATE * 2))).toBeCloseTo(0.25, 2);
  });

  it("dissolves the sound where the picture dissolves", () => {
    const enter = { kind: "dissolve", length: 30 } as const;
    const project = make([
      { id: "a", length: 30 },
      { id: "b", start: 30, length: 30, enter },
    ]);
    const [first, second] = voicesOf(project, new Map([["s", sound]]));
    expect(first.end / RATE).toBe(2);
    expect(first.down).toBe(RATE);
    expect(second.up).toBe(RATE);
  });

  it("is silent when the track is off", () => {
    expect(voicesOf(make([{}], true), new Map([["s", sound]]))).toEqual([]);
  });

  it("bends loud sound and never leaves the range", () => {
    expect(soft(0.5)).toBe(0.5);
    expect(soft(4)).toBeLessThanOrEqual(1);
    expect(soft(-4)).toBeGreaterThanOrEqual(-1);
    expect(soft(0.81)).toBeCloseTo(0.81, 3);
  });
});

describe("listening", () => {
  // Half a second of quiet, a word, a long pause, a word, a short pause, a word.
  const word = tone(RATE, 0.6, 220, 0.6);
  const quiet = (seconds: number) => tone(RATE, seconds, 60, 0.002);
  const speech = store(
    Float32Array.from([
      ...quiet(0.5),
      ...word,
      ...quiet(1.2),
      ...word,
      ...quiet(0.2),
      ...word,
      ...quiet(0.8),
    ]),
  );
  const all = speech.left.length / RATE;

  it("finds the words and joins those with a short pause", () => {
    const parts = spokenParts(speech, 0, all);
    expect(parts).toHaveLength(2);
    expect(parts[0][0]).toBeCloseTo(0.38, 1);
    expect(parts[0][1]).toBeCloseTo(1.22, 1);
    expect(parts[1][0]).toBeCloseTo(2.18, 1);
    expect(parts[1][1]).toBeCloseTo(3.82, 1);
  });

  it("leaves even sound alone", () => {
    expect(spokenParts(sound, 0, 4)).toEqual([[0, 4]]);
  });

  it("draws a bar for every hundredth of a second", () => {
    const bars = barsOf(speech);
    expect(bars).toHaveLength(Math.ceil(all * 100));
    expect(bars[10]).toBeLessThan(3);
    expect(bars[80]).toBeGreaterThan(140);
  });
});
