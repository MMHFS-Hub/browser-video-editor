import { edit, editClip, endStep, picked, useProject, usePicked } from "../app/editor";
import { library } from "../app/library";
import { playhead } from "../app/player";
import { useStore } from "../app/store";
import { FONTS } from "../engine/fonts";
import { PLAIN } from "../project/defaults";
import {
  assetOf,
  keepParts,
  placeAt,
  secondOf,
  setPlace,
  setSpeed,
  toggleKey,
} from "../project/edit";
import { LOOKS } from "../project/looks";
import type { Clip, Look, Place, Title } from "../project/types";
import { spokenParts } from "../sound/listen";
import { CHANGES } from "./bin";
import { Slider } from "./slider";
import { Wheel } from "./wheel";

const PLACES: { name: keyof Place; label: string; from: number; to: number; rest: number }[] = [
  { name: "size", label: "Size", from: 0.1, to: 3, rest: 1 },
  { name: "x", label: "Left, right", from: -1, to: 1, rest: 0 },
  { name: "y", label: "Up, down", from: -1, to: 1, rest: 0 },
  { name: "turn", label: "Turn", from: -180, to: 180, rest: 0 },
  { name: "see", label: "Opacity", from: 0, to: 1, rest: 1 },
];

function PlacePart({ clip }: { clip: Clip }) {
  const frame = useStore(playhead, (at) => Math.floor(at));
  const now = placeAt(clip, frame);
  return (
    <details open>
      <summary>Place and size</summary>
      {PLACES.map(({ name, label, from, to, rest }) => {
        const list = clip.keys[name] ?? [];
        const here = list.some((key) => key.at === frame - clip.start);
        return (
          <Slider
            key={name}
            label={label}
            value={now[name]}
            from={from}
            to={to}
            rest={rest}
            step={name === "turn" ? 1 : 0.005}
            show={name === "turn" ? (v) => String(Math.round(v)) : undefined}
            onChange={(value) =>
              editClip(clip.id, (one) => setPlace(one, name, value, frame), `${name}-${clip.id}`)
            }
          >
            <button
              type="button"
              className="key"
              data-state={here ? "here" : list.length ? "some" : "none"}
              title="Remember this value here. Two of these make a movement."
              aria-label={`${label}: ${here ? "remove the key here" : "add a key here"}`}
              onClick={() => editClip(clip.id, (one) => toggleKey(one, name, frame))}
            />
          </Slider>
        );
      })}
    </details>
  );
}

const SLIDERS: {
  name: Exclude<keyof Look, "low" | "mid" | "high">;
  label: string;
  from: number;
  to: number;
}[] = [
  { name: "exposure", label: "Exposure", from: -3, to: 3 },
  { name: "contrast", label: "Contrast", from: -1, to: 1 },
  { name: "highlights", label: "Highlights", from: -1, to: 1 },
  { name: "shadows", label: "Shadows", from: -1, to: 1 },
  { name: "warmth", label: "Warmth", from: -1, to: 1 },
  { name: "tint", label: "Tint", from: -1, to: 1 },
  { name: "vibrance", label: "Vibrance", from: -1, to: 1 },
  { name: "saturation", label: "Saturation", from: -1, to: 1 },
  { name: "sharpen", label: "Sharpen", from: 0, to: 1 },
  { name: "fade", label: "Faded blacks", from: 0, to: 1 },
  { name: "vignette", label: "Dark corners", from: 0, to: 1 },
  { name: "grain", label: "Film grain", from: 0, to: 1 },
];

function ColourPart({ clip }: { clip: Clip }) {
  const set = (some: Partial<Look>, step: string | null = null) =>
    editClip(clip.id, (one) => ({ ...one, look: { ...one.look, ...some } }), step);
  return (
    <details open>
      <summary>Colour</summary>
      <ul className="looks">
        {LOOKS.map(({ name, look }) => (
          <li key={name}>
            <button
              type="button"
              aria-pressed={
                clip.look === look || JSON.stringify(clip.look) === JSON.stringify(look)
              }
              onClick={() =>
                editClip(clip.id, (one) => ({ ...one, look: name === "None" ? PLAIN : look }))
              }
            >
              {name}
            </button>
          </li>
        ))}
      </ul>
      <div className="wheels">
        <Wheel
          label="Dark"
          value={clip.look.low}
          onChange={(low) => set({ low }, `low-${clip.id}`)}
        />
        <Wheel
          label="Middle"
          value={clip.look.mid}
          onChange={(mid) => set({ mid }, `mid-${clip.id}`)}
        />
        <Wheel
          label="Bright"
          value={clip.look.high}
          onChange={(high) => set({ high }, `high-${clip.id}`)}
        />
      </div>
      {SLIDERS.map(({ name, label, from, to }) => (
        <Slider
          key={name}
          label={label}
          value={clip.look[name]}
          from={from}
          to={to}
          show={name === "exposure" ? (v) => v.toFixed(2).replace(/\.?0+$/, "") : undefined}
          onChange={(value) => set({ [name]: value }, `${name}-${clip.id}`)}
        />
      ))}
      <button
        type="button"
        className="text"
        onClick={() =>
          edit((now) => ({
            ...now,
            clips: now.clips.map((one) =>
              one.what.kind === "media" && one.track === clip.track
                ? { ...one, look: clip.look }
                : one,
            ),
          }))
        }
      >
        Use this colour for the whole track
      </button>
    </details>
  );
}

function SoundPart({ clip }: { clip: Clip }) {
  const now = useProject();
  const asset = assetOf(now, clip);
  const sound = useStore(library, (all) => (asset ? all[asset.id]?.sound : undefined));
  const seconds = (frames: number) => frames / now.fps;
  const most = Math.max(0.1, seconds(clip.length) / 2);
  if (!asset?.sound) return null;

  const cutPauses = () => {
    if (!sound || clip.what.kind !== "media") return;
    const { speed } = clip.what;
    const from = clip.what.in;
    const to = secondOf(clip, clip.start + clip.length, now.fps);
    const parts = spokenParts(sound, from, to).map(([a, b]): [number, number] => [
      clip.start + Math.round(((a - from) / speed) * now.fps),
      clip.start + Math.round(((b - from) / speed) * now.fps),
    ]);
    edit((all) => keepParts(all, clip.id, parts));
    picked.set([]);
  };

  return (
    <details open>
      <summary>Sound</summary>
      <Slider
        label="Volume"
        value={clip.volume}
        from={0}
        to={2}
        rest={1}
        onChange={(volume) => editClip(clip.id, (one) => ({ ...one, volume }), `volume-${clip.id}`)}
      />
      {(["fadeIn", "fadeOut"] as const).map((name) => (
        <Slider
          key={name}
          label={name === "fadeIn" ? "Fade in" : "Fade out"}
          value={seconds(clip[name])}
          from={0}
          to={most}
          step={0.05}
          show={(v) => v.toFixed(1)}
          onChange={(value) =>
            editClip(
              clip.id,
              (one) => ({ ...one, [name]: Math.round(value * now.fps) }),
              `${name}-${clip.id}`,
            )
          }
        />
      ))}
      <button type="button" className="text" disabled={!sound} onClick={cutPauses}>
        Cut the pauses out
      </button>
    </details>
  );
}

function TitlePart({ clip, title }: { clip: Clip; title: Title }) {
  const set = (some: Partial<Title>, step: string | null = null) =>
    editClip(
      clip.id,
      (one) => ({ ...one, what: { kind: "title", title: { ...title, ...some } } }),
      step,
    );
  return (
    <details open>
      <summary>Text</summary>
      <textarea
        aria-label="Text of the title"
        dir="auto"
        rows={2}
        value={title.text}
        onChange={(event) => set({ text: event.target.value }, `text-${clip.id}`)}
        onBlur={endStep}
      />
      <div className="row">
        <label>
          Font
          <select value={title.font} onChange={(event) => set({ font: event.target.value })}>
            {FONTS.map((font) => (
              <option key={font}>{font}</option>
            ))}
          </select>
        </label>
        <label>
          Colour
          <input
            type="color"
            value={title.colour}
            onChange={(event) => set({ colour: event.target.value }, `colour-${clip.id}`)}
            onBlur={endStep}
          />
        </label>
      </div>
      <div className="row">
        <label>
          Style
          <select
            value={title.style}
            onChange={(event) => set({ style: event.target.value as Title["style"] })}
          >
            <option value="plain">Plain</option>
            <option value="tape">Measuring tape</option>
            <option value="chalk">Chalk line</option>
            <option value="box">Box</option>
          </select>
        </label>
        <label>
          Comes in
          <select
            value={title.motion}
            onChange={(event) => set({ motion: event.target.value as Title["motion"] })}
          >
            <option value="rise">Word by word</option>
            <option value="fade">Softly</option>
            <option value="type">Letter by letter</option>
            <option value="none">At once</option>
          </select>
        </label>
      </div>
      <Slider
        label="Letters"
        value={title.size}
        from={0.02}
        to={0.5}
        rest={0.14}
        step={0.005}
        onChange={(size) => set({ size }, `letters-${clip.id}`)}
      />
    </details>
  );
}

const SPEEDS = [0.25, 0.5, 1, 1.5, 2, 4];

export function Inspector() {
  const now = useProject();
  const clip = usePicked();
  const many = useStore(picked, (ids) => ids.length);
  if (!clip) {
    return (
      <aside className="inspector" aria-label="Settings">
        <p className="empty">
          {many > 1
            ? `${many} clips are picked. Press Delete to take them out.`
            : "Pick a clip on the timeline to change its colour, size, sound or speed."}
        </p>
        <dl className="keys">
          {[
            ["Space", "Play or pause"],
            ["S", "Cut at the playhead"],
            ["Delete", "Take a clip out"],
            ["Shift + Delete", "Take it out and close the gap"],
            ["[ and ]", "Trim to the playhead"],
            ["← →", "One frame back or on"],
            ["+ and −", "Zoom the timeline"],
            ["Ctrl or ⌘ + Z", "Undo"],
          ].map(([key, what]) => (
            <div key={key}>
              <dt>{key}</dt>
              <dd>{what}</dd>
            </div>
          ))}
        </dl>
      </aside>
    );
  }
  const asset = assetOf(now, clip);
  const seen = clip.what.kind === "title" || asset?.kind !== "sound";
  return (
    <aside className="inspector" aria-label="Settings of the picked clip" key={clip.id}>
      <h2>
        {clip.what.kind === "title" ? clip.what.title.text.split("\n")[0] || "Title" : asset?.name}
      </h2>
      {clip.what.kind === "title" && <TitlePart clip={clip} title={clip.what.title} />}
      {seen && clip.what.kind === "media" && <ColourPart clip={clip} />}
      {seen && <PlacePart clip={clip} />}
      <SoundPart clip={clip} />
      {clip.what.kind === "media" && asset?.kind !== "picture" && (
        <details open>
          <summary>Speed</summary>
          <div className="speeds">
            {SPEEDS.map((speed) => (
              <button
                key={speed}
                type="button"
                aria-pressed={clip.what.kind === "media" && clip.what.speed === speed}
                onClick={() => edit((all) => setSpeed(all, clip.id, speed))}
              >
                {speed}×
              </button>
            ))}
          </div>
        </details>
      )}
      {clip.enter && (
        <details open>
          <summary>Change at the start</summary>
          <div className="row">
            <label>
              Kind
              <select
                value={clip.enter.kind}
                onChange={(event) => {
                  const kind = event.target.value as NonNullable<Clip["enter"]>["kind"];
                  editClip(clip.id, (one) => ({
                    ...one,
                    enter: one.enter && { ...one.enter, kind },
                  }));
                }}
              >
                {CHANGES.map(({ kind, name }) => (
                  <option key={kind} value={kind}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="text"
              onClick={() => editClip(clip.id, (one) => ({ ...one, enter: null }))}
            >
              Remove
            </button>
          </div>
          <Slider
            label="Seconds"
            value={clip.enter.length / now.fps}
            from={1 / now.fps}
            to={Math.min(3, clip.length / now.fps)}
            rest={0.8}
            step={1 / now.fps}
            show={(v) => v.toFixed(1)}
            onChange={(value) =>
              editClip(
                clip.id,
                (one) => ({
                  ...one,
                  enter: one.enter && {
                    ...one.enter,
                    length: Math.max(1, Math.round(value * now.fps)),
                  },
                }),
                `enter-${clip.id}`,
              )
            }
          />
        </details>
      )}
    </aside>
  );
}
