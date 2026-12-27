import type { Clip, Id, Look, Place, Project, Title, Wheel } from "./types";

export const CALM: Wheel = { x: 0, y: 0, level: 0 };

export const PLAIN: Look = {
  exposure: 0,
  contrast: 0,
  highlights: 0,
  shadows: 0,
  warmth: 0,
  tint: 0,
  saturation: 0,
  vibrance: 0,
  fade: 0,
  sharpen: 0,
  vignette: 0,
  grain: 0,
  low: CALM,
  mid: CALM,
  high: CALM,
};

export const CENTRE: Place = { x: 0, y: 0, size: 1, turn: 0, see: 1 };

export const TITLE: Title = {
  text: "Your title",
  font: "Barlow Condensed",
  size: 0.14,
  colour: "#ffffff",
  style: "plain",
  motion: "rise",
};

let count = 0;
export const newId = (): Id => `${Date.now().toString(36)}${(count++).toString(36)}`;

export function newClip(
  some: Partial<Clip> & Pick<Clip, "track" | "start" | "length" | "what">,
): Clip {
  return {
    id: newId(),
    place: CENTRE,
    keys: {},
    look: PLAIN,
    volume: 1,
    fadeIn: 0,
    fadeOut: 0,
    enter: null,
    ...some,
  };
}

export const EMPTY: Project = {
  name: "Untitled",
  fps: 30,
  width: 1920,
  height: 1080,
  assets: [],
  tracks: [
    { id: "p3", kind: "picture", off: false },
    { id: "p2", kind: "picture", off: false },
    { id: "p1", kind: "picture", off: false },
    { id: "s1", kind: "sound", off: false },
    { id: "s2", kind: "sound", off: false },
  ],
  clips: [],
};

export const FORMATS = [
  { name: "Wide 16:9", width: 1920, height: 1080 },
  { name: "Reel 9:16", width: 1080, height: 1920 },
  { name: "Square 1:1", width: 1080, height: 1080 },
  { name: "Post 4:5", width: 1080, height: 1350 },
] as const;
