import { useEffect, useRef, useState } from "react";
import { edit, editClip, endStep, picked, project, useProject, usePicked } from "../app/editor";
import { attach, pause, playhead, playing, scopeOn, seek, toggle } from "../app/player";
import { useStore } from "../app/store";
import { assetOf, endOf, lengthOf, placeAt, setPlace, snap } from "../project/edit";
import { planOf } from "../project/plan";
import type { Clip, Project } from "../project/types";
import { Icon } from "./icons";
import { timecode } from "./time";

/** The size of a clip in parts of the frame, when it covers the frame at size 1. */
function boxOf(now: Project, clip: Clip) {
  const asset = assetOf(now, clip);
  if (!asset?.width) return { w: 1, h: 1 };
  const cover = Math.max(now.width / asset.width, now.height / asset.height);
  return { w: (asset.width * cover) / now.width, h: (asset.height * cover) / now.height };
}

/** The frame round the picked clip: drag it to move, drag a corner to resize. */
function Handles({ clip, field }: { clip: Clip; field: React.RefObject<HTMLDivElement | null> }) {
  const now = useProject();
  const frame = useStore(playhead, (at) => at);
  const drag = useRef<{ x: number; y: number; clip: Clip; corner: boolean; far: number } | null>(
    null,
  );
  const place = placeAt(clip, frame);
  const { w, h } = boxOf(now, clip);
  const ratio = now.width / now.height;

  const begin = (event: React.PointerEvent, corner: boolean) => {
    event.stopPropagation();
    pause();
    const box = field.current!.getBoundingClientRect();
    const cx = box.left + box.width * (0.5 + place.x);
    const cy = box.top + box.height * (0.5 + place.y);
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      x: event.clientX,
      y: event.clientY,
      clip,
      corner,
      far: Math.hypot(event.clientX - cx, event.clientY - cy),
    };
  };
  const move = (event: React.PointerEvent) => {
    const from = drag.current;
    if (!from) return;
    const box = field.current!.getBoundingClientRect();
    const at = placeAt(from.clip, frame);
    if (from.corner) {
      const cx = box.left + box.width * (0.5 + at.x);
      const cy = box.top + box.height * (0.5 + at.y);
      const far = Math.hypot(event.clientX - cx, event.clientY - cy);
      let size = Math.max(0.05, Math.min(6, (at.size * far) / Math.max(1, from.far)));
      if (Math.abs(size - 1) < 0.02) size = 1;
      editClip(clip.id, () => setPlace(from.clip, "size", size, frame), `size-${clip.id}`);
      return;
    }
    const reach = 7;
    const free = (value: number, size: number) => snap(value, 0, [0], reach / size)?.start ?? value;
    const x = free(at.x + (event.clientX - from.x) / box.width, box.width);
    const y = free(at.y + (event.clientY - from.y) / box.height, box.height);
    editClip(
      clip.id,
      () => setPlace(setPlace(from.clip, "x", x, frame), "y", y, frame),
      `place-${clip.id}`,
    );
  };
  const end = () => {
    drag.current = null;
    endStep();
  };

  return (
    <div
      className="handles"
      style={{
        left: `${(0.5 + place.x) * 100}%`,
        top: `${(0.5 + place.y) * 100}%`,
        width: `${w * place.size * 100}%`,
        height: `${h * place.size * 100}%`,
        rotate: `${place.turn}deg`,
        aspectRatio: String(ratio),
      }}
      onPointerDown={(event) => begin(event, false)}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
    >
      {["nw", "ne", "sw", "se"].map((corner) => (
        <i
          key={corner}
          data-corner={corner}
          onPointerDown={(event) => begin(event, true)}
          onPointerMove={move}
          onPointerUp={end}
        />
      ))}
    </div>
  );
}

function Timecode() {
  const now = useProject();
  const frame = useStore(playhead, (at) => Math.floor(at));
  return (
    <p className="timecode">
      <output>{timecode(frame, now.fps)}</output>
      <span>{timecode(lengthOf(now), now.fps)}</span>
    </p>
  );
}

export function Preview() {
  const now = useProject();
  const clip = usePicked();
  const isPlaying = useStore(playing, (on) => on);
  const showScope = useStore(scopeOn, (on) => on);
  const inView = useStore(playhead, (at) => clip !== null && at >= clip.start && at < endOf(clip));
  const room = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const scope = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });

  // As large as the room allows, in the shape of the film.
  useEffect(() => {
    const measure = () => {
      const box = room.current!.getBoundingClientRect();
      const scale = Math.min(box.width / now.width, box.height / now.height);
      setSize({ width: Math.floor(now.width * scale), height: Math.floor(now.height * scale) });
    };
    const observer = new ResizeObserver(measure);
    observer.observe(room.current!);
    return () => observer.disconnect();
  }, [now.width, now.height]);

  useEffect(() => {
    if (!size.width || !canvas.current) return;
    const dense = Math.min(window.devicePixelRatio || 1, now.width / size.width);
    const even = (n: number) => Math.max(2, Math.round((n * dense) / 2) * 2);
    attach({
      canvas: canvas.current,
      scope: showScope ? scope.current : null,
      width: even(size.width),
      height: even(size.height),
    });
    return () => attach(null);
  }, [size, now.width, showScope]);

  /** A click on the picture picks what is on top there. */
  const pick = (event: React.PointerEvent) => {
    const box = field.current!.getBoundingClientRect();
    const px = (event.clientX - box.left) / box.width - 0.5;
    const py = (event.clientY - box.top) / box.height - 0.5;
    const at = playhead.get();
    const all = project();
    const hit = planOf(all, Math.floor(at))
      .reverse()
      .find(({ clip: one }) => {
        const place = placeAt(one, at);
        const { w, h } = boxOf(all, one);
        const title = one.what.kind === "title" ? 0.45 : 1;
        return (
          Math.abs(px - place.x) < (w * place.size) / 2 &&
          Math.abs(py - place.y) < (h * place.size * title) / 2
        );
      });
    picked.set(hit ? [hit.clip.id] : []);
  };

  return (
    <section className="preview" aria-label="Preview">
      <div ref={room} className="room">
        <div
          ref={field}
          className="screen"
          style={{ width: size.width, height: size.height }}
          onPointerDown={pick}
        >
          <canvas ref={canvas} role="img" aria-label="The film at the playhead" />
          {clip && inView && !isPlaying && assetOf(now, clip)?.kind !== "sound" && (
            <Handles key={clip.id} clip={clip} field={field} />
          )}
        </div>
      </div>
      {showScope && (
        <canvas
          ref={scope}
          className="scope"
          role="img"
          aria-label="How bright red, green and blue are, from left to right in the picture"
        />
      )}
      <div className="transport">
        <Timecode />
        <div>
          <button type="button" title="To the start (Home)" onClick={() => seek(0)}>
            <Icon name="back" />
          </button>
          <button
            type="button"
            className="main"
            title="Play or pause (Space)"
            aria-label={isPlaying ? "Pause" : "Play"}
            onClick={toggle}
          >
            <Icon name={isPlaying ? "pause" : "play"} />
          </button>
          <button type="button" title="To the end (End)" onClick={() => seek(lengthOf(now) - 1)}>
            <Icon name="on" />
          </button>
        </div>
        <button
          type="button"
          className="quiet"
          aria-pressed={showScope}
          title="Show or hide the colour scope"
          onClick={() => scopeOn.set((on) => !on)}
        >
          <Icon name="scope" />
          Scope
        </button>
      </div>
    </section>
  );
}

/** Used by the format menu. The clips keep covering the new shape. */
export const setFormat = (width: number, height: number) =>
  edit((now) => ({ ...now, width, height }));
