import { clipsOn, endOf } from "./edit";
import type { Change, Clip, Project } from "./types";

/** What has to be drawn for one track on one frame. */
export type Part = {
  clip: Clip;
  /** The clip that is being replaced, while a change runs. */
  before: Clip | null;
  change: { kind: Change["kind"]; share: number } | null;
};

/** From the lowest track to the highest. */
export function planOf(project: Project, frame: number): Part[] {
  const parts: Part[] = [];
  for (const track of [...project.tracks].reverse()) {
    if (track.kind !== "picture" || track.off) continue;
    const list = clipsOn(project, track.id);
    const i = list.findIndex((clip) => frame >= clip.start && frame < endOf(clip));
    if (i < 0) continue;
    const clip = list[i];
    const passed = frame - clip.start;
    const length = Math.min(clip.enter?.length ?? 0, clip.length);
    if (!clip.enter || passed >= length) {
      parts.push({ clip, before: null, change: null });
      continue;
    }
    const last = list[i - 1];
    parts.push({
      clip,
      before: last && endOf(last) === clip.start ? last : null,
      change: { kind: clip.enter.kind, share: (passed + 0.5) / length },
    });
  }
  return parts;
}
