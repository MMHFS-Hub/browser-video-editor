/** Times on the timeline are whole frames. Times inside a file are seconds. */

export type Id = string;

export type Asset = {
  id: Id;
  name: string;
  kind: "video" | "picture" | "sound";
  /** Seconds. 0 for a picture. */
  length: number;
  width: number;
  height: number;
  sound: boolean;
};

/** A colour wheel: how far the colour is pulled, and how bright. All -1 to 1. */
export type Wheel = { x: number; y: number; level: number };

export type Look = {
  /** In stops: 1 is twice as bright. */
  exposure: number;
  contrast: number;
  highlights: number;
  shadows: number;
  warmth: number;
  tint: number;
  saturation: number;
  vibrance: number;
  /** 0 to 1 from here. */
  fade: number;
  sharpen: number;
  vignette: number;
  grain: number;
  low: Wheel;
  mid: Wheel;
  high: Wheel;
};

/** What can move: x and y in parts of the picture, size, degrees, opacity. */
export type Place = { x: number; y: number; size: number; turn: number; see: number };
/** `at` counts frames from the start of the clip. */
export type Key = { at: number; value: number };
export type Keys = Partial<Record<keyof Place, Key[]>>;

export type TitleStyle = "plain" | "tape" | "chalk" | "box";
export type TitleMotion = "none" | "fade" | "rise" | "type";
export type Title = {
  text: string;
  font: string;
  /** Height of the letters in parts of the picture height. */
  size: number;
  colour: string;
  style: TitleStyle;
  motion: TitleMotion;
};

export type ChangeKind = "dissolve" | "black" | "scissors" | "slide" | "wipe" | "zoom";
export type Change = { kind: ChangeKind; length: number };

export type Media = { kind: "media"; asset: Id; in: number; speed: number };

export type Clip = {
  id: Id;
  track: Id;
  start: number;
  length: number;
  what: Media | { kind: "title"; title: Title };
  place: Place;
  keys: Keys;
  look: Look;
  /** 0 to 2. */
  volume: number;
  /** Of the sound, in frames. */
  fadeIn: number;
  fadeOut: number;
  /** How the clip takes over from the one before it. */
  enter: Change | null;
};

export type Track = { id: Id; kind: "picture" | "sound"; off: boolean };

export type Project = {
  name: string;
  fps: number;
  width: number;
  height: number;
  assets: Asset[];
  /** The first one lies on top. */
  tracks: Track[];
  clips: Clip[];
};
