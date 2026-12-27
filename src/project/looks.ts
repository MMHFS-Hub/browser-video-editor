import { CALM, PLAIN } from "./defaults";
import type { Look } from "./types";

/** Ready-made looks. A click sets all sliders at once. */
export const LOOKS: { name: string; look: Look }[] = [
  { name: "None", look: PLAIN },
  {
    name: "Golden",
    look: {
      ...PLAIN,
      exposure: 0.12,
      contrast: 0.18,
      warmth: 0.42,
      vibrance: 0.3,
      shadows: 0.12,
      vignette: 0.22,
      low: { x: 0.02, y: -0.1, level: 0 },
      high: { x: 0.12, y: 0.1, level: 0 },
    },
  },
  {
    name: "Monsoon",
    look: {
      ...PLAIN,
      exposure: -0.1,
      contrast: 0.12,
      warmth: -0.32,
      tint: -0.18,
      saturation: -0.22,
      fade: 0.22,
      grain: 0.18,
      low: { x: -0.1, y: -0.06, level: 0.02 },
    },
  },
  {
    name: "Teal and rust",
    look: {
      ...PLAIN,
      contrast: 0.28,
      saturation: 0.08,
      vibrance: 0.18,
      vignette: 0.2,
      low: { x: -0.22, y: -0.12, level: -0.03 },
      mid: { x: 0.06, y: 0.02, level: 0 },
      high: { x: 0.22, y: 0.12, level: 0.02 },
    },
  },
  {
    name: "Neon night",
    look: {
      ...PLAIN,
      exposure: 0.35,
      contrast: 0.34,
      saturation: 0.32,
      highlights: 0.2,
      tint: 0.22,
      low: { x: 0.05, y: -0.22, level: 0 },
      high: { x: 0.12, y: -0.08, level: 0.04 },
    },
  },
  {
    name: "Old print",
    look: {
      ...PLAIN,
      contrast: -0.14,
      warmth: 0.26,
      saturation: -0.26,
      fade: 0.42,
      grain: 0.42,
      vignette: 0.34,
      low: { x: 0.1, y: 0.02, level: 0.04 },
      high: { x: 0.06, y: 0.1, level: -0.04 },
    },
  },
  {
    name: "Silver",
    look: {
      ...PLAIN,
      contrast: 0.36,
      saturation: -1,
      shadows: 0.08,
      sharpen: 0.35,
      grain: 0.26,
      vignette: 0.26,
      low: CALM,
    },
  },
];
