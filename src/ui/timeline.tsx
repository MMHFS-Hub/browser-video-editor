import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { edit, endStep, picked, project, useProject } from "../app/editor";
import { addFiles, library } from "../app/library";
import { pause, playhead, playing, seek } from "../app/player";
import { createStore, useStore } from "../app/store";
import {
  assetOf,
  clipOf,
  closeGaps,
  edges,
  endOf,
  lengthOf,
  put,
  remove,
  snap,
  split,
  trimEnd,
  trimStart,
  trimTogether,
} from "../project/edit";
import type { Clip, Project, Track } from "../project/types";
import { BARS } from "../sound/listen";
import { addAsset } from "./bin";
import { Icon } from "./icons";

/** Pixels for one frame. */
export const zoom = createStore(1.6);
/** Keeps the clips of the lowest picture track together, whatever happens to them. */
const magnet = createStore(true);
const mainOf = (now: Project) => now.tracks.findLast((track) => track.kind === "picture")?.id ?? "";

/** A frame where an edge has just clicked into place. */
const stuck = createStore<number | null>(null);

const REACH = 9;
const RULER = 34;
const LEAST = 0.08;
const MOST = 24;

function underPlayhead(at: number) {
  const under = project().clips.filter((clip) => at > clip.start && at < endOf(clip));
  const chosen = under.filter((clip) => picked.get().includes(clip.id));
  return chosen.length ? chosen : under;
}

/** Cuts what is picked at the playhead, or everything under it when nothing is. */
export function cutHere() {
  const at = Math.floor(playhead.get());
  const list = underPlayhead(at);
  if (list.length) edit((now) => list.reduce((all, clip) => split(all, clip.id, at), now));
}

export function deletePicked(close: boolean) {
  const ids = picked.get();
  if (!ids.length) return;
  edit((now) => {
    const main = mainOf(now);
    const after = remove(now, ids, close);
    const touched = now.clips.some((clip) => clip.track === main && ids.includes(clip.id));
    return magnet.get() && touched ? closeGaps(after, main) : after;
  });
  picked.set([]);
}

function trimClip(now: Project, clip: Clip, side: "start" | "end", at: number) {
  if (magnet.get() && clip.track === mainOf(now)) return trimTogether(now, clip.id, side, at);
  return (side === "start" ? trimStart : trimEnd)(now, clip.id, at);
}

/** Trims what lies under the playhead: the picked clips, or all when none is. */
export function trimTo(side: "start" | "end") {
  const at = Math.floor(playhead.get());
  const list = underPlayhead(at);
  if (list.length) edit((now) => list.reduce((all, clip) => trimClip(all, clip, side, at), now));
}

const NUMBERS = '600 14px "Barlow Condensed"';
/** A canvas doesn't draw itself again when its font arrives. */
const fontHere = createStore(false);
void document.fonts.load(NUMBERS, "0123456789").then(() => fontHere.set(true));

/** The yellow measuring tape above the tracks. */
function Tape({
  left,
  width,
  scale,
  fps,
}: {
  left: number;
  width: number;
  scale: number;
  fps: number;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const font = useStore(fontHere, (here) => here);
  useLayoutEffect(() => {
    const el = canvas.current;
    if (!el || !width) return;
    const dense = window.devicePixelRatio || 1;
    el.width = width * dense;
    el.height = RULER * dense;
    const c = el.getContext("2d")!;
    c.scale(dense, dense);
    const second = scale * fps;
    // Numbers stand at least 58 pixels apart.
    const every = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600].find((n) => n * second >= 58) ?? 1200;
    const parts =
      [0.1, 0.2, 0.5, 1, 2, 5, 10, 30, 60].find((n) => n * second >= 6.5 && every % n < 1e-6) ??
      every;
    c.fillStyle = "#1d1c1a";
    c.font = NUMBERS;
    c.textBaseline = "middle";
    const first = Math.floor(left / second / parts) * parts;
    for (let i = 0; ; i++) {
      const t = first + i * parts;
      const x = Math.round((t * second - left) * 2) / 2;
      if (x > width) break;
      const big = Math.abs(t / every - Math.round(t / every)) < 1e-6;
      const half = Math.abs((t * 2) / every - Math.round((t * 2) / every)) < 1e-6;
      const high = big ? 13 : half ? 9 : 5;
      c.fillRect(x, 0, big ? 1.5 : 1, high);
      c.fillRect(x, RULER - high, big ? 1.5 : 1, high);
      if (big) {
        const whole = Math.round(t);
        const text =
          whole >= 60
            ? `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`
            : `${whole}`;
        c.fillText(text, x + 5, RULER / 2 + 0.5);
      }
    }
  }, [left, width, scale, fps, font]);
  return <canvas ref={canvas} className="tape" style={{ width, height: RULER }} />;
}

/** The film strip or the sound of a clip. Only the part in view is drawn. */
function Inside({
  clip,
  scale,
  from,
  to,
}: {
  clip: Clip;
  scale: number;
  from: number;
  to: number;
}) {
  const now = useProject();
  const canvas = useRef<HTMLCanvasElement>(null);
  const asset = assetOf(now, clip);
  const loaded = useStore(library, (all) => (asset ? all[asset.id] : undefined));
  const strip = loaded?.strip;
  const bars = loaded?.bars;
  const track = now.tracks.find((one) => one.id === clip.track);

  useLayoutEffect(() => {
    const el = canvas.current;
    if (!el || clip.what.kind !== "media" || to <= from) return;
    const dense = window.devicePixelRatio || 1;
    const width = to - from;
    const height = el.clientHeight;
    if (!height) return;
    el.width = width * dense;
    el.height = height * dense;
    const c = el.getContext("2d")!;
    c.scale(dense, dense);
    const { speed } = clip.what;
    const secondsAt = (x: number) =>
      (clip.what as { in: number }).in + (x / scale / now.fps) * speed;
    if (track?.kind === "picture" && strip) {
      const wide = (strip.width / strip.height) * height;
      for (let i = Math.floor(from / wide); i * wide < to; i++) {
        const at = Math.min(
          strip.pictures.length - 1,
          Math.max(0, Math.round(secondsAt((i + 0.5) * wide) / strip.every)),
        );
        if (strip.pictures[at]) c.drawImage(strip.pictures[at], i * wide - from, 0, wide, height);
      }
    }
    if (bars) {
      const low = track?.kind === "sound" ? height / 2 : height - 8;
      const most = track?.kind === "sound" ? height - 14 : 15;
      c.fillStyle = track?.kind === "sound" ? "#cfe3d3" : "rgb(255 255 255 / 0.75)";
      for (let x = 0; x < width; x += 2) {
        const a = Math.floor(secondsAt(from + x) * BARS);
        const b = Math.max(a + 1, Math.floor(secondsAt(from + x + 2) * BARS));
        let value = 0;
        for (let k = a; k < b && k < bars.length; k++) value = Math.max(value, bars[k]);
        const high = Math.max(1, (value / 255) * most * Math.min(1.4, clip.volume));
        c.fillRect(x, low - high / 2, 1.2, high);
      }
    }
  }, [clip, scale, from, to, strip, bars, now.fps, track?.kind]);

  return <canvas ref={canvas} style={{ left: from, width: Math.max(0, to - from) }} />;
}

type Drag = {
  mode: "move" | "start" | "end";
  original: Project;
  clip: Clip;
  x: number;
  moved: boolean;
};

function ClipView({
  clip,
  scale,
  view,
}: {
  clip: Clip;
  scale: number;
  view: { left: number; width: number };
}) {
  const now = useProject();
  const chosen = useStore(picked, (ids) => ids.includes(clip.id));
  const drag = useRef<Drag | null>(null);
  const asset = assetOf(now, clip);
  const refused = useStore(library, (all) => asset && all[asset.id]?.state === "refused");
  const left = clip.start * scale;
  const width = clip.length * scale;
  // In steps, so that scrolling doesn't draw all the time.
  const from = Math.max(0, Math.floor((view.left - left) / 400) * 400);
  const to = Math.min(width, Math.ceil((view.left + view.width - left) / 400) * 400);

  const begin = (event: React.PointerEvent, mode: Drag["mode"]) => {
    if (event.button) return;
    event.stopPropagation();
    if (event.shiftKey && mode === "move") {
      picked.set((ids) =>
        ids.includes(clip.id) ? ids.filter((id) => id !== clip.id) : [...ids, clip.id],
      );
      return;
    }
    if (!chosen) picked.set([clip.id]);
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { mode, original: project(), clip, x: event.clientX, moved: false };
  };

  const move = (event: React.PointerEvent) => {
    const state = drag.current;
    if (!state) return;
    const dx = event.clientX - state.x;
    if (!state.moved && Math.abs(dx) < 3 && state.mode !== "move") return;
    const under = document
      .elementsFromPoint(event.clientX, event.clientY)
      .find((el) => el instanceof HTMLElement && el.dataset.track) as HTMLElement | undefined;
    const { original, mode } = state;
    const own = state.clip;
    const kind = original.tracks.find((track) => track.id === own.track)?.kind;
    const over = original.tracks.find((track) => track.id === under?.dataset.track);
    const track = mode === "move" && over && over.kind === kind ? over.id : own.track;
    if (!state.moved && Math.abs(dx) < 3 && track === own.track) return;
    state.moved = true;
    const by = dx / scale;
    const reach = event.altKey ? 0 : REACH / scale;
    const list = edges(original, [own.id], Math.floor(playhead.get()));
    const step = `${mode}-${own.id}`;
    if (mode === "move") {
      const wish = own.start + by;
      const hold = snap(wish, own.length, list, reach);
      stuck.set(hold?.edge ?? null);
      const main = mainOf(original);
      const together = magnet.get() && (own.track === main || track === main);
      edit(() => {
        const next = put(original, own, track, hold?.start ?? wish);
        return together ? closeGaps(next, main) : next;
      }, step);
    } else {
      const wish = (mode === "start" ? own.start : endOf(own)) + by;
      const hold = snap(wish, 0, list, reach);
      stuck.set(hold?.edge ?? null);
      const at = Math.round(hold?.start ?? wish);
      edit(() => trimClip(original, own, mode, at), step);
      // Show the picture at the edge that is being moved.
      const now = clipOf(project(), own.id);
      if (now && !playing.get()) seek(mode === "start" ? now.start : endOf(now) - 1);
    }
  };

  const end = () => {
    if (drag.current && !drag.current.moved && picked.get().length > 1) picked.set([clip.id]);
    drag.current = null;
    stuck.set(null);
    endStep();
  };

  const title = clip.what.kind === "title" ? clip.what.title.text.replace("\n", " ") : asset?.name;
  const speed = clip.what.kind === "media" && clip.what.speed !== 1 ? `${clip.what.speed}×` : "";
  const keys = Object.values(clip.keys).flat();
  const kind = clip.what.kind === "title" ? "title" : (asset?.kind ?? "video");

  return (
    <div
      className="clip"
      data-kind={kind}
      data-chosen={chosen}
      data-refused={refused || undefined}
      style={{ left, width }}
      role="button"
      tabIndex={0}
      aria-label={`${title}, ${(clip.length / now.fps).toFixed(1)} seconds`}
      aria-pressed={chosen}
      onPointerDown={(event) => begin(event, "move")}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
      onKeyDown={(event) => {
        if (event.key === "Enter") picked.set([clip.id]);
      }}
    >
      <div className="cloth">
        {clip.what.kind === "media" && <Inside clip={clip} scale={scale} from={from} to={to} />}
        {clip.enter && (
          <span className="enter" style={{ width: Math.min(width, clip.enter.length * scale) }} />
        )}
        <span
          className="name"
          style={{ marginLeft: Math.max(0, Math.min(view.left - left, width - 60)) }}
        >
          {title}
          {speed && <b>{speed}</b>}
        </span>
        {chosen &&
          keys.map((key, i) => <i key={i} className="point" style={{ left: key.at * scale }} />)}
      </div>
      <i
        className="grip"
        data-side="start"
        onPointerDown={(event) => begin(event, "start")}
        onPointerMove={move}
        onPointerUp={end}
      />
      <i
        className="grip"
        data-side="end"
        onPointerDown={(event) => begin(event, "end")}
        onPointerMove={move}
        onPointerUp={end}
      />
    </div>
  );
}

function TrackHead({ track, name }: { track: Track; name: string }) {
  const sound = track.kind === "sound";
  return (
    <div className="head" data-kind={track.kind}>
      <span>{name}</span>
      <button
        type="button"
        aria-pressed={!track.off}
        title={sound ? "Hear or mute this track" : "Show or hide this track"}
        aria-label={`${name}: ${track.off ? "off" : "on"}`}
        onClick={() =>
          edit((now) => ({
            ...now,
            tracks: now.tracks.map((one) =>
              one.id === track.id ? { ...one, off: !one.off } : one,
            ),
          }))
        }
      >
        <Icon name={sound ? (track.off ? "silent" : "loud") : track.off ? "hidden" : "eye"} />
      </button>
    </div>
  );
}

/** The red thread. It moves without React, many times a second. */
function Thread({
  scale,
  scroller,
}: {
  scale: number;
  scroller: React.RefObject<HTMLDivElement | null>;
}) {
  const thread = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const place = () => {
      const x = Math.floor(playhead.get()) * scale;
      if (thread.current) thread.current.style.translate = `${x}px 0`;
      const room = scroller.current;
      if (!room || !playing.get()) return;
      // Turn the page when the thread leaves the window.
      if (x > room.scrollLeft + room.clientWidth - 60 || x < room.scrollLeft) {
        room.scrollTo({ left: Math.max(0, x - 80) });
      }
    };
    place();
    return playhead.subscribe(place);
  }, [scale, scroller]);
  return (
    <div ref={thread} className="thread">
      <svg viewBox="0 0 16 20" aria-hidden="true">
        <path d="M1 0h14v11l-7 8-7-8z" />
      </svg>
    </div>
  );
}

export function Timeline() {
  const now = useProject();
  const scale = useStore(zoom, (z) => z);
  const hold = useStore(stuck, (at) => at);
  const some = useStore(picked, (ids) => ids.length > 0);
  const together = useStore(magnet, (on) => on);
  const scroller = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ left: 0, width: 0 });
  const [over, setOver] = useState<string | null>(null);
  const scrubbing = useRef(false);
  const length = lengthOf(now);
  const wide = Math.max(view.width, (length + now.fps * 6) * scale);

  useEffect(() => {
    const room = scroller.current!;
    const measure = () => setView({ left: room.scrollLeft, width: room.clientWidth });
    measure();
    room.addEventListener("scroll", measure, { passive: true });
    const observer = new ResizeObserver(measure);
    observer.observe(room);
    return () => {
      room.removeEventListener("scroll", measure);
      observer.disconnect();
    };
  }, []);

  /** Zooms, and keeps the frame under the pointer where it is. */
  const zoomTo = useCallback((next: number, x?: number) => {
    const room = scroller.current!;
    const old = zoom.get();
    const value = Math.min(MOST, Math.max(LEAST, next));
    const at = x ?? Math.min(room.clientWidth, Math.max(0, playhead.get() * old - room.scrollLeft));
    const frame = (room.scrollLeft + at) / old;
    zoom.set(value);
    requestAnimationFrame(() => {
      room.scrollLeft = frame * value - at;
    });
  }, []);

  const fit = useCallback(() => {
    const room = scroller.current!;
    const all = Math.max(lengthOf(project()), project().fps * 2);
    zoom.set(Math.min(MOST, Math.max(LEAST, (room.clientWidth - 48) / all)));
    room.scrollLeft = 0;
  }, []);

  // The whole film fits at first.
  const fitted = useRef("");
  useEffect(() => {
    const key = now.clips.length ? now.name : "";
    if (!view.width || !key || fitted.current) return;
    fitted.current = key;
    fit();
  }, [view.width, now, fit]);

  useEffect(() => {
    const room = scroller.current!;
    const wheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const box = room.getBoundingClientRect();
      zoomTo(zoom.get() * Math.exp(-event.deltaY * 0.01), event.clientX - box.left);
    };
    room.addEventListener("wheel", wheel, { passive: false });
    const key = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLElement && event.target.closest("input, textarea, select"))
        return;
      if (event.metaKey || event.ctrlKey) return;
      if (event.key === "+" || event.key === "=") zoomTo(zoom.get() * 1.35);
      if (event.key === "-") zoomTo(zoom.get() / 1.35);
      if (event.key === "0") fit();
    };
    window.addEventListener("keydown", key);
    return () => {
      room.removeEventListener("wheel", wheel);
      window.removeEventListener("keydown", key);
    };
  }, [zoomTo, fit]);

  const scrub = (event: React.PointerEvent) => {
    const box = scroller.current!.getBoundingClientRect();
    const frame = (event.clientX - box.left + scroller.current!.scrollLeft) / scale;
    const near = snap(frame, 0, edges(now, [], -1), 5 / scale);
    seek(near?.start ?? frame);
  };

  const drop = async (event: React.DragEvent, track: Track) => {
    event.preventDefault();
    setOver(null);
    const box = scroller.current!.getBoundingClientRect();
    const start = Math.max(0, (event.clientX - box.left + scroller.current!.scrollLeft) / scale);
    const known = now.assets.find((one) => one.id === event.dataTransfer.getData("text/asset"));
    const list = known ? [known] : await addFiles(event.dataTransfer.files);
    let at = start;
    for (const asset of list) {
      const fits = (asset.kind === "sound") === (track.kind === "sound");
      addAsset(asset, fits ? track.id : undefined, fits ? at : undefined);
      at += asset.length * now.fps;
    }
  };

  const names = new Map<string, string>();
  for (const kind of ["picture", "sound"] as const) {
    const list = now.tracks.filter((track) => track.kind === kind);
    list.forEach((track, i) =>
      names.set(track.id, kind === "picture" ? `Picture ${list.length - i}` : `Sound ${i + 1}`),
    );
  }

  return (
    <section className="timeline" aria-label="Timeline">
      <div className="tools">
        <button type="button" onClick={cutHere} title="Cut at the playhead (S)">
          <Icon name="cut" />
          Cut
        </button>
        <button
          type="button"
          disabled={!some}
          onClick={() => deletePicked(false)}
          title="Take out (Delete)"
        >
          <Icon name="bin" />
          Delete
        </button>
        <button
          type="button"
          aria-pressed={together}
          title="Keep the clips of Picture 1 together, without gaps"
          onClick={() => {
            magnet.set((on) => !on);
            if (magnet.get()) edit((all) => closeGaps(all, mainOf(all)));
          }}
        >
          <Icon name="magnet" />
          Magnet
        </button>
        <span className="grow" />
        <button
          type="button"
          aria-label="Zoom out"
          title="Zoom out (−)"
          onClick={() => zoomTo(scale / 1.35)}
        >
          <Icon name="minus" />
        </button>
        <button
          type="button"
          aria-label="Zoom in"
          title="Zoom in (+)"
          onClick={() => zoomTo(scale * 1.35)}
        >
          <Icon name="plus" />
        </button>
        <button type="button" onClick={fit} title="Show the whole film (0)">
          <Icon name="fit" />
          Fit
        </button>
      </div>
      <div className="table">
        <div className="heads">
          <div style={{ height: RULER }} />
          {now.tracks.map((track) => (
            <TrackHead key={track.id} track={track} name={names.get(track.id)!} />
          ))}
        </div>
        <div ref={scroller} className="scroller">
          <div className="lanes" style={{ width: wide }}>
            <div
              className="ruler"
              style={{ height: RULER }}
              onPointerDown={(event) => {
                event.currentTarget.setPointerCapture(event.pointerId);
                scrubbing.current = true;
                pause();
                scrub(event);
              }}
              onPointerMove={(event) => {
                if (scrubbing.current) scrub(event);
              }}
              onPointerUp={() => {
                scrubbing.current = false;
              }}
            >
              <Tape left={view.left} width={view.width} scale={scale} fps={now.fps} />
            </div>
            {now.tracks.map((track) => (
              <div
                key={track.id}
                className="lane"
                data-track={track.id}
                data-kind={track.kind}
                data-off={track.off}
                data-over={over === track.id}
                onPointerDown={(event) => {
                  picked.set([]);
                  scrub(event);
                }}
                onDragOver={(event) => {
                  event.preventDefault();
                  setOver(track.id);
                }}
                onDragLeave={() => setOver(null)}
                onDrop={(event) => void drop(event, track)}
              >
                {now.clips
                  .filter((clip) => clip.track === track.id)
                  .map((clip) => (
                    <ClipView key={clip.id} clip={clip} scale={scale} view={view} />
                  ))}
              </div>
            ))}
            {hold !== null && <div className="stuck" style={{ left: hold * scale }} />}
            <Thread scale={scale} scroller={scroller} />
          </div>
        </div>
      </div>
      {now.clips.length === 0 && (
        <p className="start">Drop a video here, or press “Add video, sound or pictures”.</p>
      )}
    </section>
  );
}
