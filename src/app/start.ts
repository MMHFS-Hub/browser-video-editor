import { EMPTY } from "../project/defaults";
import type { Project } from "../project/types";
import { DEMO, DEMO_FILES } from "./demo";
import { history, openProject, project } from "./editor";
import { dropFile, keepState, keptFile, keptFiles, keptState } from "./keep";
import { forget, library, openFile } from "./library";
import { seek } from "./player";

/** A slow or shaky line gets three chances. */
async function download(url: string): Promise<Blob> {
  for (let i = 0; ; i++) {
    try {
      const answer = await fetch(url);
      if (answer.ok) return await answer.blob();
      throw new Error(`${url}: ${answer.status}`);
    } catch (error) {
      if (i === 2) throw error;
      await new Promise((done) => setTimeout(done, 700 * (i + 1)));
    }
  }
}

/** Opens the files of a project, from this browser or, for the demo, from the site. */
async function bringFiles(now: Project) {
  for (const { id, name } of now.assets) {
    if (library.get()[id]) continue;
    const demo = DEMO_FILES[id];
    library.set((all) => ({ ...all, [id]: { name, state: "opening" } }));
    try {
      const blob = demo ? await download(demo) : await keptFile(id);
      if (blob) {
        void openFile(id, name, blob);
        continue;
      }
    } catch {
      // Falls through to the message.
    }
    library.set((all) => ({
      ...all,
      [id]: { name, state: "refused", message: "This file is missing. Add it again." },
    }));
  }
}

function open(next: Project) {
  openProject(next);
  // The demo begins black, so show a picture that says more.
  seek(next === DEMO ? 56 : 0);
  void bringFiles(next);
}

let timer = 0;
let ready = false;

/** Writes the project down a moment after the last change. */
history.subscribe(() => {
  if (!ready) return;
  window.clearTimeout(timer);
  timer = window.setTimeout(() => void keepState("project", project()).catch(() => undefined), 500);
});

export async function start() {
  const kept = await keptState<Project>("project").catch(() => undefined);
  open(kept ?? DEMO);
  ready = true;
}

export const openDemo = () => open(DEMO);

/** An empty project. The files of the last one are thrown away. */
export async function startFresh() {
  for (const id of Object.keys(library.get())) forget(id);
  open(EMPTY);
  for (const id of await keptFiles().catch(() => [])) void dropFile(String(id));
}
