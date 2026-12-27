import { useEffect, useRef, useState } from "react";
import { useProject } from "../app/editor";
import { job, startExport, stopExport } from "../app/exporter";
import { useStore } from "../app/store";
import { lengthOf } from "../project/edit";
import { megabytes, shortTime } from "./time";

const SIZES = [
  { name: "4K", high: 2160 },
  { name: "1080p", high: 1080 },
  { name: "720p", high: 720 },
] as const;
const GRADES = [
  { name: "Small file", bits: 0.055 },
  { name: "Good", bits: 0.1 },
  { name: "Best", bits: 0.18 },
] as const;

export function ExportDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const now = useProject();
  const state = useStore(job, (one) => one);
  const dialog = useRef<HTMLDialogElement>(null);
  const [size, setSize] = useState(1);
  const [grade, setGrade] = useState(1);

  useEffect(() => {
    const el = dialog.current!;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);

  // The short side gets the chosen size, so a reel in 1080p is 1080 wide.
  const scale = SIZES[size].high / Math.min(now.width, now.height);
  const even = (n: number) => Math.round((n * scale) / 2) * 2;
  const width = even(now.width);
  const height = even(now.height);
  const bitrate = Math.round(width * height * now.fps * GRADES[grade].bits);
  const seconds = lengthOf(now) / now.fps;
  const guess = (seconds * (bitrate + 192_000)) / 8;
  const share = state.state === "running" ? state.done / state.all : 0;

  return (
    <dialog
      ref={dialog}
      className="export"
      aria-labelledby="export-title"
      onClose={() => {
        if (state.state !== "running") stopExport();
        onClose();
      }}
    >
      <h2 id="export-title">Save as MP4</h2>
      {state.state === "idle" && (
        <>
          <fieldset>
            <legend>Size</legend>
            {SIZES.map(({ name }, i) => (
              <label key={name}>
                <input type="radio" name="size" checked={size === i} onChange={() => setSize(i)} />
                <span>{name}</span>
              </label>
            ))}
          </fieldset>
          <fieldset>
            <legend>Quality</legend>
            {GRADES.map(({ name }, i) => (
              <label key={name}>
                <input
                  type="radio"
                  name="grade"
                  checked={grade === i}
                  onChange={() => setGrade(i)}
                />
                <span>{name}</span>
              </label>
            ))}
          </fieldset>
          <p>
            {width} × {height}, {now.fps} pictures a second, {shortTime(seconds)} long, up to{" "}
            {megabytes(guess)}.
          </p>
          <div className="actions">
            <button type="button" className="text" onClick={onClose}>
              Not now
            </button>
            <button
              type="button"
              className="primary"
              disabled={!seconds}
              onClick={() => void startExport({ width, height, bitrate })}
            >
              Save MP4
            </button>
          </div>
        </>
      )}
      {state.state === "running" && (
        <>
          <div
            className="pull"
            role="progressbar"
            aria-valuenow={Math.round(share * 100)}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Writing the film"
          >
            <i style={{ width: `${share * 100}%` }}>
              <b>{Math.round(share * 100)}</b>
            </i>
          </div>
          <p>
            {state.done
              ? `Writing picture ${state.done} of ${state.all}.`
              : "Getting the files ready."}{" "}
            You can close this window and go on cutting.
          </p>
          <div className="actions">
            <button type="button" className="text" onClick={stopExport}>
              Stop
            </button>
          </div>
        </>
      )}
      {state.state === "finished" && (
        <>
          <video src={state.url} controls playsInline />
          <p>
            Ready in {state.seconds.toFixed(1)} seconds, {megabytes(state.size)}.
            {state.length / state.seconds > 1.15 &&
              ` That is ${(state.length / state.seconds).toFixed(1)} times faster than playing it.`}
          </p>
          <div className="actions">
            <button type="button" className="text" onClick={stopExport}>
              Save another one
            </button>
            <a className="primary" href={state.url} download={state.name}>
              Download
            </a>
          </div>
        </>
      )}
      {state.state === "failed" && (
        <>
          <p>The film could not be written: {state.message}</p>
          <p>Try a smaller size, or open the editor in a current Chrome, Edge or Safari.</p>
          <div className="actions">
            <button type="button" className="primary" onClick={stopExport}>
              Choose again
            </button>
          </div>
        </>
      )}
    </dialog>
  );
}
