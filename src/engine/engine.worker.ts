import { exportFilm } from "./export";
import { Engine } from "./engine";
import type { EngineNews, EngineTask } from "./messages";

const engine = new Engine();
const tell = (news: EngineNews, give: Transferable[] = []) =>
  (self as unknown as Worker).postMessage(news, give);

type Draw = Extract<EngineTask, { kind: "draw" }>;
let wanted: Draw | null = null;
let busy = false;
let stopped = false;

/** Only the newest wish counts. */
async function pump() {
  if (busy) return;
  busy = true;
  while (wanted) {
    const { frame, width, height, scope } = wanted;
    wanted = null;
    try {
      await engine.show(frame, width, height, scope);
      const bitmap = engine.canvas.transferToImageBitmap();
      tell({ kind: "picture", frame, bitmap, height }, [bitmap]);
    } catch (error) {
      tell({ kind: "problem", message: String(error) });
    }
  }
  busy = false;
}

self.onmessage = async ({ data }: MessageEvent<EngineTask>) => {
  switch (data.kind) {
    case "file":
      engine.addFile(data.id, data.blob);
      break;
    case "project":
      engine.project = data.project;
      break;
    case "draw":
      wanted = data;
      void pump();
      break;
    case "stop":
      stopped = true;
      break;
    case "export":
      try {
        const started = performance.now();
        const blob = await exportFilm(
          engine,
          new Map(data.sounds),
          data.settings,
          (done, all) => tell({ kind: "progress", done, all }),
          () => stopped,
        );
        if (blob) tell({ kind: "finished", blob, seconds: (performance.now() - started) / 1000 });
      } catch (error) {
        tell({ kind: "problem", message: error instanceof Error ? error.message : String(error) });
      }
  }
};
