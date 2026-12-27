import { describe, expect, it } from "vitest";
import { EMPTY, newClip } from "../src/project/defaults";
import {
  clipOf,
  clipsOn,
  closeGaps,
  edges,
  endOf,
  keepParts,
  lengthOf,
  placeAt,
  put,
  remove,
  secondOf,
  setPlace,
  setSpeed,
  snap,
  split,
  toggleKey,
  trimEnd,
  trimStart,
  trimTogether,
  valueOf,
} from "../src/project/edit";
import { begin, redo, settle, undo, write } from "../src/project/history";
import { planOf } from "../src/project/plan";
import type { Clip, Media, Project } from "../src/project/types";

const film = {
  id: "film",
  name: "Film",
  kind: "video",
  length: 10,
  width: 1280,
  height: 720,
  sound: true,
} as const;

const clip = (id: string, start: number, length: number, some: Partial<Clip> = {}) =>
  newClip({
    id,
    track: "p1",
    start,
    length,
    what: { kind: "media", asset: "film", in: 1, speed: 1 },
    ...some,
  });

const make = (...clips: Clip[]): Project => ({ ...EMPTY, assets: [film], clips });
const media = (project: Project, id: string) => clipOf(project, id)!.what as Media;
const starts = (project: Project, track = "p1") =>
  clipsOn(project, track).map((one) => [one.id, one.start, endOf(one)]);

/** No two clips of a track may ever lie on each other. */
function tidy(project: Project) {
  for (const track of project.tracks) {
    const list = clipsOn(project, track.id);
    for (let i = 1; i < list.length; i++)
      expect(list[i].start).toBeGreaterThanOrEqual(endOf(list[i - 1]));
    for (const one of list) expect(one.length).toBeGreaterThan(0);
  }
}

describe("cutting", () => {
  it("makes two clips that show the same as one", () => {
    const before = make(clip("a", 30, 90));
    const after = split(before, "a", 60);
    const [left, right] = clipsOn(after, "p1");
    expect([left.start, left.length, right.start, right.length]).toEqual([30, 30, 60, 60]);
    for (const frame of [30, 59])
      expect(secondOf(left, frame, 30)).toBeCloseTo(secondOf(before.clips[0], frame, 30), 9);
    for (const frame of [60, 119])
      expect(secondOf(right, frame, 30)).toBeCloseTo(secondOf(before.clips[0], frame, 30), 9);
  });

  it("keeps the movement of a clip with keys", () => {
    let one = clip("a", 0, 60);
    one = toggleKey(one, "size", 0);
    one = toggleKey(one, "size", 59);
    one = setPlace(one, "size", 2, 59);
    const [left, right] = clipsOn(split(make(one), "a", 20), "p1");
    expect(placeAt(left, 10).size).toBeCloseTo(placeAt(one, 10).size, 9);
    expect(placeAt(right, 40).size).toBeCloseTo(placeAt(one, 40).size, 9);
  });

  it("leaves a clip alone at its edges", () => {
    const project = make(clip("a", 30, 90));
    expect(split(project, "a", 30)).toBe(project);
    expect(split(project, "a", 120)).toBe(project);
  });
});

describe("trimming", () => {
  it("does not move the picture", () => {
    const before = make(clip("a", 30, 90));
    const after = trimStart(before, "a", 45);
    expect(starts(after)).toEqual([["a", 45, 120]]);
    expect(secondOf(clipOf(after, "a")!, 60, 30)).toBeCloseTo(secondOf(before.clips[0], 60, 30), 9);
  });

  it("stops where the file begins and ends", () => {
    const project = make(clip("a", 100, 60));
    // One second before the clip, seven after it.
    expect(starts(trimStart(project, "a", 0))).toEqual([["a", 70, 160]]);
    expect(media(trimStart(project, "a", 0), "a").in).toBeCloseTo(0, 9);
    expect(starts(trimEnd(project, "a", 9999))).toEqual([["a", 100, 370]]);
  });

  it("stops at the next clip", () => {
    const project = make(clip("a", 0, 30), clip("b", 40, 30));
    expect(starts(trimEnd(project, "a", 99))[0]).toEqual(["a", 0, 40]);
    expect(starts(trimStart(project, "b", 0))[1]).toEqual(["b", 30, 70]);
  });

  it("can take everything behind it along", () => {
    const project = make(clip("a", 0, 60), clip("b", 60, 30), clip("c", 90, 30));
    expect(starts(trimTogether(project, "a", "end", 40))).toEqual([
      ["a", 0, 40],
      ["b", 40, 70],
      ["c", 70, 100],
    ]);
    expect(starts(trimTogether(project, "b", "end", 100))).toEqual([
      ["a", 0, 60],
      ["b", 60, 100],
      ["c", 100, 130],
    ]);
    const after = trimTogether(project, "b", "start", 70);
    expect(starts(after)).toEqual([
      ["a", 0, 60],
      ["b", 60, 80],
      ["c", 80, 110],
    ]);
    expect(media(after, "b").in).toBeCloseTo(1 + 10 / 30, 9);
    // One second of the file lies before the clip, no more.
    expect(starts(trimTogether(project, "b", "start", -99))[1]).toEqual(["b", 60, 120]);
  });

  it("always leaves one picture", () => {
    const project = make(clip("a", 0, 30));
    expect(starts(trimEnd(project, "a", -50))).toEqual([["a", 0, 1]]);
    expect(starts(trimStart(project, "a", 50))).toEqual([["a", 29, 30]]);
  });
});

describe("moving", () => {
  const project = make(clip("a", 0, 30), clip("b", 30, 30), clip("c", 60, 30));

  it("goes in between, and the others make room", () => {
    const after = put(project, clipOf(project, "c")!, "p1", 10);
    expect(starts(after)).toEqual([
      ["c", 0, 30],
      ["a", 30, 60],
      ["b", 60, 90],
    ]);
  });

  it("goes behind a clip when it is dropped on its second half", () => {
    const after = put(project, clipOf(project, "a")!, "p1", 50);
    expect(clipsOn(after, "p1").map((one) => one.id)).toEqual(["b", "a", "c"]);
    tidy(after);
  });

  it("can change the track", () => {
    const after = put(project, clipOf(project, "b")!, "p2", 45);
    expect(starts(after, "p2")).toEqual([["b", 45, 75]]);
    expect(starts(after)).toEqual([
      ["a", 0, 30],
      ["c", 60, 90],
    ]);
  });

  it("never puts two clips on each other", () => {
    let state = make(clip("a", 0, 30), clip("b", 45, 12), clip("c", 90, 77), clip("d", 170, 5));
    let seed = 7;
    const dice = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    for (let i = 0; i < 400; i++) {
      const one = state.clips[dice(state.clips.length)];
      const track = ["p1", "p2"][dice(2)];
      const at = dice(300);
      state = [
        () => put(state, one, track, at),
        () => trimStart(state, one.id, at),
        () => trimEnd(state, one.id, at),
        () => (state.clips.length < 12 ? split(state, one.id, at) : state),
        () => setSpeed(state, one.id, [0.5, 1, 2][dice(3)]),
      ][dice(5)]();
      tidy(state);
    }
  });

  it("clicks into place at other edges", () => {
    const list = edges(project, ["c"], 75);
    expect(list.sort((a, b) => a - b)).toEqual([0, 30, 60, 75]);
    expect(snap(28, 30, list, 5)).toEqual({ start: 30, edge: 30 });
    expect(snap(47, 30, list, 5)).toEqual({ start: 45, edge: 75 });
    expect(snap(100, 30, list, 5)).toBeNull();
  });
});

describe("taking out", () => {
  const project = make(clip("a", 0, 30), clip("b", 30, 30), clip("c", 80, 30));

  it("leaves a gap or closes it", () => {
    expect(starts(remove(project, ["b"]))).toEqual([
      ["a", 0, 30],
      ["c", 80, 110],
    ]);
    expect(starts(remove(project, ["b"], true))).toEqual([
      ["a", 0, 30],
      ["c", 50, 80],
    ]);
  });

  it("moves everything together", () => {
    expect(starts(closeGaps(project, "p1"))).toEqual([
      ["a", 0, 30],
      ["b", 30, 60],
      ["c", 60, 90],
    ]);
    expect(lengthOf(closeGaps(project, "p1"))).toBe(90);
  });

  it("keeps only some parts of a clip", () => {
    const after = keepParts(project, "b", [
      [32, 40],
      [50, 58],
    ]);
    const list = clipsOn(after, "p1");
    expect(list.map((one) => [one.start, one.length])).toEqual([
      [0, 30],
      [30, 8],
      [38, 8],
      [66, 30],
    ]);
    expect((list[2].what as Media).in).toBeCloseTo(1 + 20 / 30, 9);
  });
});

describe("speed", () => {
  it("shows the same part of the file in half the time", () => {
    const project = make(clip("a", 0, 60), clip("b", 60, 30));
    const after = setSpeed(project, "a", 2);
    const one = clipOf(after, "a")!;
    expect(one.length).toBe(30);
    expect(secondOf(one, 30, 30)).toBeCloseTo(3, 9);
    expect(starts(setSpeed(project, "a", 0.5))).toEqual([
      ["a", 0, 120],
      ["b", 120, 150],
    ]);
  });
});

describe("keys", () => {
  it("moves softly from one value to the next", () => {
    const list = [
      { at: 10, value: 0 },
      { at: 20, value: 1 },
    ];
    expect([0, 10, 15, 20, 99].map((at) => valueOf(list, 5, at))).toEqual([0, 0, 0.5, 1, 1]);
    expect(valueOf([], 5, 3)).toBe(5);
  });

  it("comes back to a plain value when the last key goes", () => {
    let one = toggleKey(clip("a", 0, 30), "x", 5);
    one = setPlace(one, "x", 0.3, 5);
    one = toggleKey(one, "x", 5);
    expect(one.keys).toEqual({});
    expect(one.place.x).toBe(0.3);
  });
});

describe("undo", () => {
  it("goes back and forward", () => {
    let state = begin(1);
    state = write(state, 2);
    state = write(state, 3);
    state = undo(state);
    expect(state.now).toBe(2);
    expect(redo(state).now).toBe(3);
    state = write(state, 9);
    expect(redo(state).now).toBe(9);
    expect(undo(undo(undo(state))).now).toBe(1);
  });

  it("counts one drag as one step", () => {
    let state = begin(0);
    for (let i = 1; i < 50; i++) state = write(state, i, "drag");
    state = settle(state);
    state = write(state, 100, "drag");
    expect(undo(state).now).toBe(49);
    expect(undo(undo(state)).now).toBe(0);
  });
});

describe("what is drawn", () => {
  const change = { kind: "dissolve", length: 10 } as const;
  const project = make(
    clip("a", 0, 30),
    clip("b", 30, 30, { enter: change }),
    clip("t", 20, 30, { track: "p2" }),
  );

  it("goes from the lowest track to the highest", () => {
    expect(planOf(project, 25).map((part) => part.clip.id)).toEqual(["a", "t"]);
    expect(planOf(project, 99)).toEqual([]);
  });

  it("shows two clips during a change", () => {
    const [part] = planOf(project, 34);
    expect([part.clip.id, part.before?.id, part.change?.share]).toEqual(["b", "a", 0.45]);
    expect(planOf(project, 40)[0].change).toBeNull();
  });

  it("leaves out tracks that are switched off", () => {
    const tracks = project.tracks.map((track) =>
      track.id === "p2" ? { ...track, off: true } : track,
    );
    expect(planOf({ ...project, tracks }, 25)).toHaveLength(1);
  });
});
