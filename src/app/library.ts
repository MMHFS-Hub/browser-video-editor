import type { MediaNews, MediaTask, Strip } from "../engine/messages";
import { newId } from "../project/defaults";
import type { Asset, Id } from "../project/types";
import type { Sound } from "../sound/mix";
import { edit } from "./editor";
import { keepFile } from "./keep";
import { createStore } from "./store";

/** What is known about the files, apart from the project itself. */
export type Loaded = {
  name: string;
  state: "opening" | "ready" | "refused";
  message?: string;
  blob?: Blob;
  strip?: Strip;
  sound?: Sound;
  bars?: Uint8Array;
};

export const library = createStore<Record<Id, Loaded>>({});

const worker = new Worker(new URL("../engine/media.worker.ts", import.meta.url), {
  type: "module",
});
const waiting = new Map<Id, (asset: Asset | null) => void>();

const update = (id: Id, some: Partial<Loaded>) =>
  library.set((all) => (all[id] ? { ...all, [id]: { ...all[id], ...some } } : all));

worker.onmessage = ({ data }: MessageEvent<MediaNews>) => {
  const tell = waiting.get(data.id);
  if (data.kind === "known") {
    const { id, type, length, width, height, sound } = data;
    const name = library.get()[id]?.name ?? "File";
    update(id, { state: "ready" });
    waiting.delete(id);
    tell?.({ id, name, kind: type, length, width, height, sound });
  } else if (data.kind === "strip") update(data.id, { strip: data.strip });
  else if (data.kind === "sound") update(data.id, { sound: data.sound, bars: data.bars });
  else {
    update(data.id, { state: "refused", message: data.message });
    waiting.delete(data.id);
    tell?.(null);
  }
};

/** Looks into a file. The answer comes as soon as its size and length are known. */
export function openFile(id: Id, name: string, blob: Blob): Promise<Asset | null> {
  library.set((all) => ({ ...all, [id]: { name, state: "opening", blob } }));
  return new Promise((resolve) => {
    waiting.set(id, resolve);
    worker.postMessage({ kind: "open", id, name, blob } satisfies MediaTask);
  });
}

/** Adds files of the visitor to the project. */
export async function addFiles(files: Iterable<File>): Promise<Asset[]> {
  const added = await Promise.all(
    [...files].map(async (file) => {
      const id = newId();
      const asset = await openFile(id, file.name, file);
      if (asset) void keepFile(id, file).catch(() => undefined);
      return asset;
    }),
  );
  const good = added.filter((asset) => asset !== null);
  if (good.length) edit((now) => ({ ...now, assets: [...now.assets, ...good] }));
  return good;
}

export const forget = (id: Id) =>
  library.set((all) => Object.fromEntries(Object.entries(all).filter(([key]) => key !== id)));
