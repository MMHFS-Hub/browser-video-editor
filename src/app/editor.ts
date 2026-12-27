import { EMPTY } from "../project/defaults";
import { change, clipOf } from "../project/edit";
import { begin, redo, settle, undo, write, type History } from "../project/history";
import type { Clip, Id, Project } from "../project/types";
import { createStore, useStore } from "./store";

export const history = createStore<History<Project>>(begin(EMPTY));
/** The clips that are picked at the moment. */
export const picked = createStore<Id[]>([]);

export const project = () => history.get().now;
export const useProject = () => useStore(history, (state) => state.now);

/** Changes the project. Steps with the same name in a row are undone together. */
export const edit = (next: (project: Project) => Project, step: string | null = null) =>
  history.set((state) => write(state, next(state.now), step));

export const editClip = (id: Id, next: (clip: Clip) => Clip, step: string | null = null) =>
  edit((now) => change(now, id, next), step);

export const endStep = () => history.set(settle);

const tidy = () =>
  picked.set((ids) => {
    const known = ids.filter((id) => clipOf(project(), id));
    return known.length === ids.length ? ids : known;
  });

export const goBack = () => {
  history.set(undo);
  tidy();
};
export const goForward = () => {
  history.set(redo);
  tidy();
};

export const openProject = (next: Project) => {
  picked.set([]);
  history.set(begin(next));
};

export function usePicked() {
  const ids = useStore(picked, (state) => state);
  const now = useProject();
  return ids.length === 1 ? (clipOf(now, ids[0]) ?? null) : null;
}
