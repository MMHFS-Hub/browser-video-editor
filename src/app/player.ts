import type { EngineNews, EngineTask } from "../engine/messages";
import { lengthOf } from "../project/edit";
import type { Id } from "../project/types";
import type { Sound } from "../sound/mix";
import { history, project } from "./editor";
import { library } from "./library";
import { Speaker } from "./speaker";
import { createStore } from "./store";

export const playhead = createStore(0);
export const playing = createStore(false);
export const scopeOn = createStore(true);
/** Something went wrong while drawing. */
export const trouble = createStore<string | null>(null);

type View = {
  canvas: HTMLCanvasElement;
  scope: HTMLCanvasElement | null;
  width: number;
  height: number;
};

const SCOPE = 132;
const engine = new Worker(new URL("../engine/engine.worker.ts", import.meta.url), {
  type: "module",
});
const say = (task: EngineTask) => engine.postMessage(task);
const speaker = new Speaker();
let view: View | null = null;
let asked = 0;

function draw() {
  if (!view || asked) return;
  asked = requestAnimationFrame(() => {
    asked = 0;
    if (!view) return;
    const { width, height } = view;
    const scope = scopeOn.get() && view.scope ? SCOPE : 0;
    say({ kind: "draw", frame: Math.floor(playhead.get()), width, height, scope });
  });
}

engine.onmessage = ({ data }: MessageEvent<EngineNews>) => {
  if (data.kind === "problem") trouble.set(data.message);
  if (data.kind !== "picture") return;
  const { bitmap, height } = data;
  if (view) {
    const { canvas, scope } = view;
    if (canvas.width !== bitmap.width || canvas.height !== height) {
      canvas.width = bitmap.width;
      canvas.height = height;
    }
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0);
    if (scope && bitmap.height > height) {
      const rest = bitmap.height - height;
      if (scope.width !== bitmap.width || scope.height !== rest) {
        scope.width = bitmap.width;
        scope.height = rest;
      }
      scope.getContext("2d")!.drawImage(bitmap, 0, -height);
    }
  }
  bitmap.close();
};

// The engine gets every change of the project, and every new file.
const sent = new Map<Id, Blob>();
const sendFiles = () => {
  for (const [id, { blob }] of Object.entries(library.get())) {
    if (!blob || sent.get(id) === blob) continue;
    sent.set(id, blob);
    say({ kind: "file", id, blob });
    draw();
  }
};
let last = project();
history.subscribe(() => {
  if (project() === last) return;
  last = project();
  say({ kind: "project", project: last });
  draw();
});
library.subscribe(sendFiles);
playhead.subscribe(draw);
scopeOn.subscribe(draw);
say({ kind: "project", project: last });

/** Where the picture appears. */
export function attach(next: View | null) {
  view = next;
  draw();
}

export const sounds = () =>
  new Map(
    Object.entries(library.get()).flatMap(([id, { sound }]): [Id, Sound][] =>
      sound ? [[id, sound]] : [],
    ),
  );

export function seek(frame: number) {
  const next = Math.max(0, Math.min(lengthOf(project()), Math.round(frame)));
  const was = playing.get();
  if (was) speaker.stop();
  playhead.set(next);
  if (was) speaker.start(next, project, sounds);
}

function follow() {
  if (!playing.get()) return;
  const end = lengthOf(project());
  const frame = Math.floor(speaker.frame(project().fps));
  if (frame >= end) {
    pause();
    playhead.set(Math.max(0, end - 1));
    return;
  }
  playhead.set(frame);
  requestAnimationFrame(follow);
}

export function play() {
  const end = lengthOf(project());
  if (!end || playing.get()) return;
  if (playhead.get() >= end - 1) playhead.set(0);
  playing.set(true);
  speaker.start(playhead.get(), project, sounds);
  requestAnimationFrame(follow);
}

export function pause() {
  speaker.stop();
  playing.set(false);
}

export const toggle = () => (playing.get() ? pause() : play());
