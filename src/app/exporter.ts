import type { EngineNews, EngineTask, ExportSettings } from "../engine/messages";
import type { Id } from "../project/types";
import { project } from "./editor";
import { library } from "./library";
import { pause, sounds } from "./player";
import { createStore } from "./store";

export type Job =
  | { state: "idle" }
  | { state: "running"; done: number; all: number; began: number }
  | { state: "finished"; url: string; name: string; size: number; seconds: number; length: number }
  | { state: "failed"; message: string };

export const job = createStore<Job>({ state: "idle" });
let worker: Worker | null = null;

/** Waits until the sound of all these files has been read. */
function soundReady(ids: Set<Id>) {
  const ready = () =>
    project().assets.every(({ id, sound }) => {
      const known = library.get()[id];
      return !sound || !ids.has(id) || known?.sound || known?.state === "refused";
    });
  return new Promise<void>((resolve) => {
    if (ready()) return resolve();
    const stop = library.subscribe(() => {
      if (!ready()) return;
      stop();
      resolve();
    });
  });
}

/** Writes the film in a worker of its own, so the editor stays free. */
export async function startExport(settings: ExportSettings) {
  stopExport();
  pause();
  const now = project();
  const used = new Set(
    now.clips.flatMap((clip) => (clip.what.kind === "media" ? [clip.what.asset] : [])),
  );
  const own = new Worker(new URL("../engine/engine.worker.ts", import.meta.url), {
    type: "module",
  });
  worker = own;
  const say = (task: EngineTask) => own.postMessage(task);
  const began = performance.now();
  job.set({ state: "running", done: 0, all: 1, began });
  own.onmessage = ({ data }: MessageEvent<EngineNews>) => {
    if (data.kind === "progress") {
      job.set({ state: "running", done: data.done, all: data.all, began });
    } else if (data.kind === "finished") {
      const last = job.get();
      job.set({
        state: "finished",
        url: URL.createObjectURL(data.blob),
        name: `${now.name.trim() || "Film"}.mp4`,
        size: data.blob.size,
        seconds: data.seconds,
        length: (last.state === "running" ? last.all : 0) / now.fps,
      });
      close();
    } else if (data.kind === "problem") {
      job.set({ state: "failed", message: data.message });
      close();
    }
  };
  for (const [id, { blob }] of Object.entries(library.get())) {
    if (blob && used.has(id)) say({ kind: "file", id, blob });
  }
  say({ kind: "project", project: now });
  await soundReady(used);
  // Somebody may have stopped it in the meantime.
  if (worker !== own) return;
  say({ kind: "export", settings, sounds: [...sounds()].filter(([id]) => used.has(id)) });
}

function close() {
  worker?.terminate();
  worker = null;
}

export function stopExport() {
  close();
  const now = job.get();
  if (now.state === "finished") URL.revokeObjectURL(now.url);
  job.set({ state: "idle" });
}
