import { useRef, useState } from "react";
import { edit, picked, project, useProject } from "../app/editor";
import { addFiles, library, type Loaded } from "../app/library";
import { playhead } from "../app/player";
import { useStore } from "../app/store";
import type { Strip } from "../engine/messages";
import { newClip, TITLE } from "../project/defaults";
import { clipsOn, endOf, put } from "../project/edit";
import type { Asset, Change, ChangeKind, Clip, Title } from "../project/types";
import { Icon } from "./icons";
import { shortTime } from "./time";

/** Draws one small picture of a strip. */
export function Thumb({ strip, index = 0 }: { strip?: Strip; index?: number }) {
  return (
    <canvas
      ref={(canvas) => {
        const picture = strip?.pictures[Math.min(index, strip.pictures.length - 1)];
        if (!canvas || !picture) return;
        canvas.width = strip!.width;
        canvas.height = strip!.height;
        canvas.getContext("2d")!.drawImage(picture, 0, 0);
      }}
    />
  );
}

/** The part of the timeline where something new goes: at the playhead, on a fitting track. */
export function addAsset(asset: Asset, track?: string, start?: number) {
  const now = project();
  const kind = asset.kind === "sound" ? "sound" : "picture";
  const on = track ?? [...now.tracks].reverse().find((one) => one.kind === kind)?.id ?? "p1";
  const length = Math.max(1, Math.floor((asset.length || 4) * now.fps));
  const clip = newClip({
    track: on,
    start: 0,
    length,
    what: { kind: "media", asset: asset.id, in: 0, speed: 1 },
  });
  const list = clipsOn(now, on);
  const at = start ?? (list.length ? endOf(list[list.length - 1]) : 0);
  edit((all) => put(all, clip, on, at));
  picked.set([clip.id]);
}

const TITLES: { name: string; title: Title; place?: Partial<Clip["place"]> }[] = [
  { name: "Headline", title: { ...TITLE, text: "Your headline", size: 0.17 } },
  {
    name: "Measuring tape",
    title: { ...TITLE, text: "Name, role", size: 0.08, style: "tape", motion: "fade" },
    place: { x: -0.24, y: 0.33 },
  },
  {
    name: "Chalk line",
    title: { ...TITLE, text: "Cut here", font: "Anton", size: 0.2, style: "chalk", motion: "fade" },
  },
  {
    name: "Typewriter",
    title: { ...TITLE, text: "Letter by letter", size: 0.1, motion: "type" },
  },
  {
    name: "Handwriting",
    title: { ...TITLE, text: "with love", font: "Caveat", size: 0.18, motion: "fade" },
  },
  {
    name: "اردو",
    title: { ...TITLE, text: "آپ کا عنوان", size: 0.13, motion: "fade" },
  },
];

function addTitle({ title, place }: (typeof TITLES)[number]) {
  const now = project();
  const start = Math.floor(playhead.get());
  const length = now.fps * 3;
  const free = now.tracks.filter(
    (track) =>
      track.kind === "picture" &&
      !clipsOn(now, track.id).some((clip) => clip.start < start + length && endOf(clip) > start),
  );
  // Above the film, on the lowest free track that isn't the lowest of all.
  const pictures = now.tracks.filter((track) => track.kind === "picture");
  const track = free.findLast((one) => one.id !== pictures.at(-1)?.id) ?? pictures[0];
  const clip = newClip({ track: track.id, start, length, what: { kind: "title", title } });
  edit((all) => put(all, { ...clip, place: { ...clip.place, ...place } }, track.id, start));
  picked.set([clip.id]);
}

export const CHANGES: { kind: ChangeKind; name: string }[] = [
  { kind: "scissors", name: "Scissors" },
  { kind: "dissolve", name: "Dissolve" },
  { kind: "black", name: "Through black" },
  { kind: "slide", name: "Slide" },
  { kind: "wipe", name: "Soft wipe" },
  { kind: "zoom", name: "Zoom" },
];

/** The cut that is closest to the playhead. */
function nearestCut() {
  const at = playhead.get();
  const chosen = picked.get()[0];
  const now = project();
  const pictures = now.clips.filter(
    (clip) => now.tracks.find((t) => t.id === clip.track)?.kind === "picture",
  );
  const own = pictures.find((clip) => clip.id === chosen);
  if (own) return own;
  return pictures
    .filter((clip) => clip.what.kind === "media")
    .sort((a, b) => Math.abs(a.start - at) - Math.abs(b.start - at))[0];
}

function setChange(kind: ChangeKind) {
  const clip = nearestCut();
  if (!clip) return;
  const enter: Change = { kind, length: clip.enter?.length ?? Math.min(20, clip.length) };
  edit((now) => ({
    ...now,
    clips: now.clips.map((one) => (one.id === clip.id ? { ...one, enter } : one)),
  }));
  picked.set([clip.id]);
}

function FileCard({ asset, loaded }: { asset: Asset; loaded?: Loaded }) {
  const [at, setAt] = useState(0);
  const strip = loaded?.strip;
  const count = strip?.pictures.length ?? 0;
  const used = useProject().clips.some(
    (clip) => clip.what.kind === "media" && clip.what.asset === asset.id,
  );
  return (
    <li className="file" data-kind={asset.kind}>
      <button
        type="button"
        draggable
        title={loaded?.message ?? `Add ${asset.name} to the timeline`}
        onClick={() => addAsset(asset)}
        onDragStart={(event) => event.dataTransfer.setData("text/asset", asset.id)}
        onPointerMove={(event) => {
          if (count < 2) return;
          const box = event.currentTarget.getBoundingClientRect();
          setAt(Math.floor(((event.clientX - box.left) / box.width) * count));
        }}
        onPointerLeave={() => setAt(0)}
      >
        {asset.kind === "sound" ? (
          <Bars bars={loaded?.bars} />
        ) : (
          <Thumb strip={strip} index={Math.max(0, at)} />
        )}
        {asset.length > 0 && <span className="length">{shortTime(asset.length)}</span>}
        <strong>{asset.name}</strong>
        {loaded?.state === "refused" && <em>{loaded.message}</em>}
      </button>
      {!used && (
        <button
          type="button"
          className="drop"
          aria-label={`Remove ${asset.name}`}
          title="Remove this file"
          onClick={() =>
            edit((now) => ({ ...now, assets: now.assets.filter((one) => one.id !== asset.id) }))
          }
        >
          <Icon name="close" />
        </button>
      )}
    </li>
  );
}

function Bars({ bars }: { bars?: Uint8Array }) {
  const path = bars
    ? Array.from({ length: 60 }, (_, i) => {
        const part = bars.subarray((i * bars.length) / 60, ((i + 1) * bars.length) / 60);
        const high = Math.max(1, (Math.max(0, ...part.subarray(0, 400)) / 255) * 36);
        return `M${i * 2 + 0.6} ${20 - high / 2}v${high}`;
      }).join("")
    : "M0 20h120";
  return (
    <svg className="bars" viewBox="0 0 120 40" preserveAspectRatio="none" aria-hidden="true">
      <path d={path} />
    </svg>
  );
}

const TABS = ["Files", "Titles", "Changes"] as const;

export function Bin() {
  const now = useProject();
  const files = useStore(library, (all) => all);
  const [tab, setTab] = useState<(typeof TABS)[number]>("Files");
  const chooser = useRef<HTMLInputElement>(null);

  return (
    <section className="bin" aria-label="Files, titles and changes">
      <div className="tabs" role="tablist">
        {TABS.map((name) => (
          <button
            key={name}
            type="button"
            role="tab"
            aria-selected={tab === name}
            onClick={() => setTab(name)}
          >
            {name}
          </button>
        ))}
      </div>
      {tab === "Files" && (
        <>
          <button type="button" className="add" onClick={() => chooser.current?.click()}>
            <Icon name="plus" />
            Add video, sound or pictures
          </button>
          <input
            ref={chooser}
            type="file"
            multiple
            hidden
            accept="video/*,audio/*,image/*,.mkv,.mov"
            onChange={(event) => {
              void addFiles(event.target.files ?? []);
              event.target.value = "";
            }}
          />
          <ul className="files">
            {now.assets.map((asset) => (
              <FileCard key={asset.id} asset={asset} loaded={files[asset.id]} />
            ))}
          </ul>
          <p className="hint">Your files stay on this computer. Nothing is uploaded.</p>
        </>
      )}
      {tab === "Titles" && (
        <ul className="choices">
          {TITLES.map((one) => (
            <li key={one.name}>
              <button
                type="button"
                data-style={one.title.style}
                style={{ fontFamily: `"${one.title.font}", "Noto Nastaliq Urdu"` }}
                onClick={() => addTitle(one)}
              >
                {one.name}
              </button>
            </li>
          ))}
        </ul>
      )}
      {tab === "Changes" && (
        <>
          <ul className="choices two">
            {CHANGES.map(({ kind, name }) => (
              <li key={kind}>
                <button
                  type="button"
                  className="change"
                  data-change={kind}
                  onClick={() => setChange(kind)}
                >
                  <span aria-hidden="true">
                    <b />
                    <b />
                  </span>
                  {name}
                </button>
              </li>
            ))}
          </ul>
          <p className="hint">
            Goes to the start of the picked clip, or to the cut closest to the playhead.
          </p>
        </>
      )}
    </section>
  );
}
