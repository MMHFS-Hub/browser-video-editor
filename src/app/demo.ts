import { CENTRE, newClip, PLAIN, TITLE } from "../project/defaults";
import { LOOKS } from "../project/looks";
import type { Asset, Id, Project } from "../project/types";

const film = (id: Id, name: string, length: number): Asset => ({
  id: `demo-${id}`,
  name,
  kind: "video",
  length,
  width: 1280,
  height: 720,
  sound: false,
});

export const DEMO_FILES: Record<Id, string> = {
  "demo-morning": "demo/morning.mp4",
  "demo-facade": "demo/facade.mp4",
  "demo-inside": "demo/inside.mp4",
  "demo-sunset": "demo/sunset.mp4",
  "demo-night": "demo/night.mp4",
  "demo-sea": "demo/sea.m4a",
};

const look = (name: string) => LOOKS.find((one) => one.name === name)?.look ?? PLAIN;
const S = 24;

/** A short film that is cut already, so there is something to play with. */
export const DEMO: Project = {
  name: "Ufuq, a day by the sea",
  fps: S,
  width: 1920,
  height: 1080,
  tracks: [
    { id: "p3", kind: "picture", off: false },
    { id: "p2", kind: "picture", off: false },
    { id: "p1", kind: "picture", off: false },
    { id: "s1", kind: "sound", off: false },
    { id: "s2", kind: "sound", off: false },
  ],
  assets: [
    film("morning", "Morning.mp4", 6),
    film("facade", "Going up.mp4", 5),
    film("inside", "Flat 2101.mp4", 6),
    film("sunset", "Balcony.mp4", 6),
    film("night", "Night.mp4", 6),
    {
      id: "demo-sea",
      name: "Sea.m4a",
      kind: "sound",
      length: 24,
      width: 0,
      height: 0,
      sound: true,
    },
  ],
  clips: [
    newClip({
      id: "d1",
      track: "p1",
      start: 0,
      length: 5 * S,
      what: { kind: "media", asset: "demo-morning", in: 0, speed: 1 },
      look: look("Golden"),
      enter: { kind: "black", length: 20 },
    }),
    newClip({
      id: "d2",
      track: "p1",
      start: 5 * S,
      length: 4 * S,
      what: { kind: "media", asset: "demo-facade", in: 0.4, speed: 1 },
      look: look("Golden"),
      enter: { kind: "scissors", length: 22 },
    }),
    newClip({
      id: "d3",
      track: "p1",
      start: 9 * S,
      length: 5 * S,
      what: { kind: "media", asset: "demo-inside", in: 0.5, speed: 1 },
      enter: { kind: "zoom", length: 16 },
    }),
    newClip({
      id: "d4",
      track: "p1",
      start: 14 * S,
      length: 5 * S,
      what: { kind: "media", asset: "demo-sunset", in: 0.6, speed: 1 },
      look: look("Teal and rust"),
      enter: { kind: "dissolve", length: 24 },
    }),
    newClip({
      id: "d5",
      track: "p1",
      start: 19 * S,
      length: 5 * S,
      what: { kind: "media", asset: "demo-night", in: 0.5, speed: 1 },
      look: look("Neon night"),
      enter: { kind: "scissors", length: 24 },
    }),
    newClip({
      id: "t1",
      track: "p2",
      start: 26,
      length: 78,
      what: {
        kind: "title",
        title: { ...TITLE, text: "A day by the sea", size: 0.17, motion: "rise" },
      },
    }),
    newClip({
      id: "t2",
      track: "p2",
      start: 9 * S + 30,
      length: 72,
      what: {
        kind: "title",
        title: { ...TITLE, text: "21st floor, 171 m²", size: 0.075, style: "tape", motion: "fade" },
      },
      place: { ...CENTRE, x: -0.27, y: 0.34 },
    }),
    newClip({
      id: "t3",
      track: "p2",
      start: 20 * S,
      length: 90,
      what: {
        kind: "title",
        title: { ...TITLE, text: "افق", size: 0.27, motion: "fade", colour: "#ffe2a0" },
      },
      place: { ...CENTRE, x: -0.2 },
      keys: {
        size: [
          { at: 0, value: 0.94 },
          { at: 89, value: 1.06 },
        ],
      },
    }),
    newClip({
      id: "a1",
      track: "s1",
      start: 0,
      length: 24 * S,
      what: { kind: "media", asset: "demo-sea", in: 0, speed: 1 },
      volume: 0.8,
      fadeIn: 24,
      fadeOut: 36,
    }),
  ],
};
