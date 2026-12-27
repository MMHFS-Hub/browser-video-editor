/** Everything that changes a project. Each function returns a new one. */

import { newId } from "./defaults";
import type { Clip, Id, Key, Keys, Place, Project } from "./types";

export const endOf = (clip: Clip) => clip.start + clip.length;

export const lengthOf = (project: Project) =>
  project.clips.reduce((end, clip) => Math.max(end, endOf(clip)), 0);

export const clipOf = (project: Project, id: Id) => project.clips.find((clip) => clip.id === id);

export const assetOf = (project: Project, clip: Clip) =>
  clip.what.kind === "media"
    ? project.assets.find((asset) => asset.id === (clip.what as { asset: Id }).asset)
    : undefined;

/** The clips of a track, from left to right. */
export const clipsOn = (project: Project, track: Id) =>
  project.clips.filter((clip) => clip.track === track).sort((a, b) => a.start - b.start);

/** The second inside the file that belongs to a frame of the timeline. */
export const secondOf = (clip: Clip, frame: number, fps: number) =>
  clip.what.kind === "media" ? clip.what.in + ((frame - clip.start) / fps) * clip.what.speed : 0;

export const change = (project: Project, id: Id, what: (clip: Clip) => Clip): Project => ({
  ...project,
  clips: project.clips.map((clip) => (clip.id === id ? what(clip) : clip)),
});

/** How many frames the file has left before the start and after the end of the clip. */
export function spare(project: Project, clip: Clip) {
  const asset = assetOf(project, clip);
  if (clip.what.kind !== "media" || !asset?.length) return { before: Infinity, after: Infinity };
  const perFrame = clip.what.speed / project.fps;
  return {
    before: Math.floor(clip.what.in / perFrame + 1e-6),
    after: Math.floor((asset.length - clip.what.in) / perFrame + 1e-6) - clip.length,
  };
}

const moveKeys = (keys: Keys, by: number): Keys =>
  Object.fromEntries(
    Object.entries(keys).map(([name, list]) => [
      name,
      list.map((key) => ({ ...key, at: key.at + by })),
    ]),
  );

const smooth = (t: number) => t * t * (3 - 2 * t);

export function valueOf(list: Key[] | undefined, plain: number, at: number) {
  if (!list?.length) return plain;
  if (at <= list[0].at) return list[0].value;
  for (let i = 1; i < list.length; i++) {
    const a = list[i - 1];
    const b = list[i];
    if (at < b.at) return a.value + (b.value - a.value) * smooth((at - a.at) / (b.at - a.at));
  }
  return list[list.length - 1].value;
}

/** Where a clip stands on a frame. */
export function placeAt(clip: Clip, frame: number): Place {
  const at = frame - clip.start;
  const { place, keys } = clip;
  return {
    x: valueOf(keys.x, place.x, at),
    y: valueOf(keys.y, place.y, at),
    size: valueOf(keys.size, place.size, at),
    turn: valueOf(keys.turn, place.turn, at),
    see: valueOf(keys.see, place.see, at),
  };
}

/** Sets a value. When it has keys already, it sets or adds the key on this frame. */
export function setPlace(clip: Clip, name: keyof Place, value: number, frame: number): Clip {
  const list = clip.keys[name];
  if (!list?.length) return { ...clip, place: { ...clip.place, [name]: value } };
  const at = Math.max(0, Math.min(clip.length - 1, frame - clip.start));
  const rest = list.filter((key) => key.at !== at);
  const next = [...rest, { at, value }].sort((a, b) => a.at - b.at);
  return { ...clip, keys: { ...clip.keys, [name]: next } };
}

/** Adds a key on this frame, or takes it away again. */
export function toggleKey(clip: Clip, name: keyof Place, frame: number): Clip {
  const at = Math.max(0, Math.min(clip.length - 1, frame - clip.start));
  const list = clip.keys[name] ?? [];
  const value = valueOf(list, clip.place[name], at);
  const without = list.filter((key) => key.at !== at);
  if (without.length < list.length) {
    const keys = { ...clip.keys, [name]: without };
    if (without.length) return { ...clip, keys };
    delete keys[name];
    return { ...clip, keys, place: { ...clip.place, [name]: value } };
  }
  return {
    ...clip,
    keys: { ...clip.keys, [name]: [...list, { at, value }].sort((a, b) => a.at - b.at) },
  };
}

/** Cuts a clip in two. */
export function split(project: Project, id: Id, frame: number): Project {
  const clip = clipOf(project, id);
  if (!clip || frame <= clip.start || frame >= endOf(clip)) return project;
  const by = frame - clip.start;
  const left: Clip = {
    ...clip,
    length: by,
    fadeOut: 0,
    fadeIn: Math.min(clip.fadeIn, by),
    enter: clip.enter && { ...clip.enter, length: Math.min(clip.enter.length, by) },
  };
  const right: Clip = {
    ...clip,
    id: newId(),
    start: frame,
    length: clip.length - by,
    fadeIn: 0,
    fadeOut: Math.min(clip.fadeOut, clip.length - by),
    enter: null,
    keys: moveKeys(clip.keys, -by),
    what:
      clip.what.kind === "media"
        ? { ...clip.what, in: secondOf(clip, frame, project.fps) }
        : clip.what,
  };
  return {
    ...project,
    clips: project.clips.flatMap((one) => (one.id === id ? [left, right] : [one])),
  };
}

const neighbours = (project: Project, clip: Clip) => {
  const list = clipsOn(project, clip.track);
  const i = list.findIndex((one) => one.id === clip.id);
  return { before: list[i - 1], after: list[i + 1] };
};

/** Moves the left edge. The picture stays where it is, only less or more of it is seen. */
export function trimStart(project: Project, id: Id, frame: number): Project {
  const clip = clipOf(project, id);
  if (!clip) return project;
  const { before } = neighbours(project, clip);
  const first = Math.max(0, before ? endOf(before) : 0, clip.start - spare(project, clip).before);
  const start = Math.round(Math.max(first, Math.min(endOf(clip) - 1, frame)));
  const by = start - clip.start;
  if (!by) return project;
  return change(project, id, () => ({
    ...clip,
    start,
    length: clip.length - by,
    keys: moveKeys(clip.keys, -by),
    fadeIn: Math.min(clip.fadeIn, clip.length - by),
    fadeOut: Math.min(clip.fadeOut, clip.length - by),
    what:
      clip.what.kind === "media"
        ? { ...clip.what, in: Math.max(0, secondOf(clip, start, project.fps)) }
        : clip.what,
  }));
}

/** Moves the right edge. */
export function trimEnd(project: Project, id: Id, frame: number): Project {
  const clip = clipOf(project, id);
  if (!clip) return project;
  const { after } = neighbours(project, clip);
  const last = Math.min(after ? after.start : Infinity, endOf(clip) + spare(project, clip).after);
  const end = Math.round(Math.max(clip.start + 1, Math.min(last, frame)));
  if (end === endOf(clip)) return project;
  const length = end - clip.start;
  return change(project, id, () => ({
    ...clip,
    length,
    fadeIn: Math.min(clip.fadeIn, length),
    fadeOut: Math.min(clip.fadeOut, length),
  }));
}

/**
 * Trims a clip on a track without gaps. Its start stays where it is, and
 * everything behind it moves along.
 */
export function trimTogether(
  project: Project,
  id: Id,
  side: "start" | "end",
  frame: number,
): Project {
  const clip = clipOf(project, id);
  if (!clip) return project;
  const { before, after } = spare(project, clip);
  const cut =
    side === "start"
      ? Math.max(-before, Math.min(clip.length - 1, Math.round(frame - clip.start)))
      : Math.max(-after, Math.min(clip.length - 1, Math.round(endOf(clip) - frame)));
  if (!cut) return project;
  const length = clip.length - cut;
  const trimmed: Clip = {
    ...clip,
    length,
    keys: side === "start" ? moveKeys(clip.keys, -cut) : clip.keys,
    fadeIn: Math.min(clip.fadeIn, length),
    fadeOut: Math.min(clip.fadeOut, length),
    what:
      clip.what.kind === "media" && side === "start"
        ? { ...clip.what, in: Math.max(0, secondOf(clip, clip.start + cut, project.fps)) }
        : clip.what,
  };
  return {
    ...project,
    clips: project.clips.map((one) => {
      if (one.id === id) return trimmed;
      const behind = one.track === clip.track && one.start >= endOf(clip);
      return behind ? { ...one, start: one.start - cut } : one;
    }),
  };
}

/** Pushes clips to the right, just as far as needed, until none lies on another. */
function makeRoom(project: Project, track: Id, first: Id): Project {
  const list = clipsOn(project, track).sort(
    (a, b) => a.start - b.start || (a.id === first ? -1 : b.id === first ? 1 : 0),
  );
  const starts = new Map<Id, number>();
  let free = 0;
  for (const clip of list) {
    const start = Math.max(clip.start, free);
    starts.set(clip.id, start);
    free = start + clip.length;
  }
  return {
    ...project,
    clips: project.clips.map((clip) =>
      starts.has(clip.id) ? { ...clip, start: starts.get(clip.id)! } : clip,
    ),
  };
}

/**
 * Puts a clip on a track. When another one is in the way, the clip goes before or
 * after it, whichever is closer, and the rest makes room.
 */
export function put(project: Project, clip: Clip, track: Id, start: number): Project {
  let at = Math.max(0, Math.round(start));
  const others = clipsOn(project, track).filter((one) => one.id !== clip.id);
  for (const other of others) {
    const inside = at >= other.start && at < endOf(other);
    if (!inside) continue;
    at = at - other.start < other.length / 2 ? other.start : endOf(other);
    break;
  }
  const placed = { ...clip, track, start: at };
  const known = project.clips.some((one) => one.id === clip.id);
  return makeRoom(
    {
      ...project,
      clips: known
        ? project.clips.map((one) => (one.id === clip.id ? placed : one))
        : [...project.clips, placed],
    },
    track,
    clip.id,
  );
}

/** Takes clips out. With `close` everything behind them moves up. */
export function remove(project: Project, ids: Id[], close = false): Project {
  const gone = project.clips.filter((clip) => ids.includes(clip.id));
  let clips = project.clips.filter((clip) => !ids.includes(clip.id));
  if (close) {
    clips = clips.map((clip) => {
      const by = gone
        .filter((one) => one.track === clip.track && one.start < clip.start)
        .reduce((sum, one) => sum + one.length, 0);
      return by ? { ...clip, start: clip.start - by } : clip;
    });
  }
  return { ...project, clips };
}

/** Moves the clips of a track together. */
export function closeGaps(project: Project, track: Id): Project {
  const starts = new Map<Id, number>();
  let free = 0;
  for (const clip of clipsOn(project, track)) {
    starts.set(clip.id, free);
    free += clip.length;
  }
  return {
    ...project,
    clips: project.clips.map((clip) =>
      starts.has(clip.id) ? { ...clip, start: starts.get(clip.id)! } : clip,
    ),
  };
}

/** Plays the same part of the file faster or slower. */
export function setSpeed(project: Project, id: Id, speed: number): Project {
  const clip = clipOf(project, id);
  if (!clip || clip.what.kind !== "media" || speed === clip.what.speed) return project;
  const length = Math.max(1, Math.round((clip.length * clip.what.speed) / speed));
  const scale = length / clip.length;
  const keys = Object.fromEntries(
    Object.entries(clip.keys).map(([name, list]) => [
      name,
      list.map((key) => ({ ...key, at: Math.round(key.at * scale) })),
    ]),
  );
  const changed = change(project, id, () => ({
    ...clip,
    length,
    keys,
    fadeIn: Math.min(clip.fadeIn, length),
    fadeOut: Math.min(clip.fadeOut, length),
    what: { ...clip.what, speed } as Clip["what"],
  }));
  return makeRoom(changed, clip.track, id);
}

/** Splits a clip so that only some parts of it stay, and moves them together. */
export function keepParts(project: Project, id: Id, parts: [number, number][]): Project {
  const clip = clipOf(project, id);
  if (!clip || clip.what.kind !== "media" || !parts.length) return project;
  const pieces: Clip[] = [];
  let at = clip.start;
  parts.forEach(([from, to], i) => {
    const length = to - from;
    if (length < 1) return;
    pieces.push({
      ...clip,
      id: i ? newId() : clip.id,
      start: at,
      length,
      enter: i ? null : clip.enter,
      fadeIn: 0,
      fadeOut: 0,
      keys: moveKeys(clip.keys, -(from - clip.start)),
      what: { ...clip.what, in: secondOf(clip, from, project.fps) } as Clip["what"],
    });
    at += length;
  });
  if (!pieces.length) return project;
  const saved = endOf(clip) - at;
  return {
    ...project,
    clips: project.clips.flatMap((one) => {
      if (one.id === id) return pieces;
      const later = one.track === clip.track && one.start >= endOf(clip);
      return [later ? { ...one, start: one.start - saved } : one];
    }),
  };
}

/** Frames where an edge likes to stop: other edges, the playhead and the start. */
export function edges(project: Project, except: Id[], playhead: number) {
  const list = new Set([0, playhead]);
  for (const clip of project.clips) {
    if (except.includes(clip.id)) continue;
    list.add(clip.start);
    list.add(endOf(clip));
  }
  return [...list];
}

/** The closest edge within reach, for a clip that starts here and is this long. */
export function snap(start: number, length: number, list: number[], reach: number) {
  let best: { start: number; edge: number } | null = null;
  let least = reach + 1e-9;
  for (const edge of list) {
    for (const own of length ? [0, length] : [0]) {
      const away = Math.abs(start + own - edge);
      if (away < least) {
        least = away;
        best = { start: edge - own, edge };
      }
    }
  }
  return best;
}
