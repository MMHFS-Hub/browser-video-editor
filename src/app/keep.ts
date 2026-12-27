/** Keeps the files and the project in the browser, so that a reload loses nothing. */

const NAME = "qainchi";
let open: Promise<IDBDatabase> | null = null;

function database() {
  open ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(NAME, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore("files");
      request.result.createObjectStore("state");
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return open;
}

async function ask<T>(
  store: "files" | "state",
  mode: IDBTransactionMode,
  what: (store: IDBObjectStore) => IDBRequest<T>,
) {
  const base = await database();
  return new Promise<T>((resolve, reject) => {
    const request = what(base.transaction(store, mode).objectStore(store));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export const keepFile = (id: string, blob: Blob) =>
  ask("files", "readwrite", (store) => store.put(blob, id));
export const keptFile = (id: string) =>
  ask<Blob | undefined>("files", "readonly", (store) => store.get(id));
export const keptFiles = () =>
  ask<IDBValidKey[]>("files", "readonly", (store) => store.getAllKeys());
export const dropFile = (id: string) => ask("files", "readwrite", (store) => store.delete(id));

export const keepState = <T>(key: string, value: T) =>
  ask("state", "readwrite", (store) => store.put(value, key));
export const keptState = <T>(key: string) =>
  ask<T | undefined>("state", "readonly", (store) => store.get(key));
