import type { Id, Project } from "../project/types";
import type { Sound } from "../sound/mix";

/** What the page tells the worker that draws. */
export type EngineTask =
  | { kind: "file"; id: Id; blob: Blob }
  | { kind: "project"; project: Project }
  | { kind: "draw"; frame: number; width: number; height: number; scope: number }
  | { kind: "export"; settings: ExportSettings; sounds: [Id, Sound][] }
  | { kind: "stop" };

export type ExportSettings = {
  width: number;
  height: number;
  /** Bits per second. */
  bitrate: number;
};

/** And what comes back. */
export type EngineNews =
  | { kind: "picture"; frame: number; bitmap: ImageBitmap; height: number }
  | { kind: "progress"; done: number; all: number }
  | { kind: "finished"; blob: Blob; seconds: number }
  | { kind: "problem"; message: string };

/** What the page asks about a file, and what comes back. */
export type MediaTask = { kind: "open"; id: Id; blob: Blob; name: string };
export type Strip = { every: number; pictures: ImageBitmap[]; width: number; height: number };
export type MediaNews =
  | {
      kind: "known";
      id: Id;
      type: "video" | "picture" | "sound";
      length: number;
      width: number;
      height: number;
      sound: boolean;
    }
  | { kind: "strip"; id: Id; strip: Strip }
  | { kind: "sound"; id: Id; sound: Sound; bars: Uint8Array }
  | { kind: "refused"; id: Id; message: string };
