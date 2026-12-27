import { useEffect, useState } from "react";
import {
  edit,
  endStep,
  goBack,
  goForward,
  history,
  picked,
  project,
  useProject,
} from "../app/editor";
import { job } from "../app/exporter";
import { addFiles } from "../app/library";
import { playhead, seek, toggle, trouble } from "../app/player";
import { openDemo, startFresh } from "../app/start";
import { useStore } from "../app/store";
import { FORMATS } from "../project/defaults";
import { lengthOf } from "../project/edit";
import { addAsset, Bin } from "./bin";
import { ExportDialog } from "./export-dialog";
import { Icon } from "./icons";
import { Inspector } from "./inspector";
import { Preview, setFormat } from "./preview";
import { cutHere, deletePicked, Timeline, trimTo } from "./timeline";

function TopBar({ onExport }: { onExport: () => void }) {
  const now = useProject();
  const past = useStore(history, (state) => state.past.length > 0);
  const future = useStore(history, (state) => state.future.length > 0);
  const work = useStore(job, (state) => state);
  const format = FORMATS.findIndex(
    ({ width, height }) => width === now.width && height === now.height,
  );
  return (
    <header className="top">
      <h1>
        <svg viewBox="0 0 32 32" aria-hidden="true">
          <path d="M9.5 21.5 23 3M22.5 21.5 9 3" />
          <circle cx="7.5" cy="24.5" r="4" />
          <circle cx="24.5" cy="24.5" r="4" />
        </svg>
        Qainchi
        <span lang="ur" dir="rtl">
          قینچی
        </span>
      </h1>
      <input
        className="title"
        aria-label="Name of the film"
        value={now.name}
        onChange={(event) => edit((all) => ({ ...all, name: event.target.value }), "name")}
        onBlur={endStep}
      />
      <div className="group">
        <button type="button" disabled={!past} onClick={goBack} title="Undo" aria-label="Undo">
          <Icon name="undo" />
        </button>
        <button
          type="button"
          disabled={!future}
          onClick={goForward}
          title="Do it again"
          aria-label="Do it again"
        >
          <Icon name="redo" />
        </button>
      </div>
      <span className="grow" />
      <label className="format">
        <span className="hidden">Shape of the film</span>
        <select
          value={format}
          onChange={(event) => {
            const next = FORMATS[Number(event.target.value)];
            setFormat(next.width, next.height);
          }}
        >
          {FORMATS.map(({ name }, i) => (
            <option key={name} value={i}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        className="quiet"
        onClick={() => {
          if (
            !project().clips.length ||
            window.confirm("Start with an empty film? The one you have now is gone then.")
          ) {
            void startFresh();
          }
        }}
      >
        New
      </button>
      <button type="button" className="quiet" onClick={openDemo}>
        Demo
      </button>
      <button type="button" className="primary" onClick={onExport}>
        {work.state === "running"
          ? `Writing, ${Math.round((work.done / work.all) * 100)}%`
          : "Save MP4"}
      </button>
    </header>
  );
}

const typing = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  target.closest(
    "textarea, select, input:not([type=range]):not([type=radio]):not([type=checkbox])",
  );

function onKey(event: KeyboardEvent) {
  if (typing(event.target) || document.querySelector("dialog[open]")) return;
  const command = event.ctrlKey || event.metaKey;
  const slider = event.target instanceof HTMLInputElement;
  const now = Math.floor(playhead.get());
  const big = project().fps;
  const act = (() => {
    if (command) {
      if (event.key === "z" || event.key === "Z") return event.shiftKey ? goForward : goBack;
      if (event.key === "y") return goForward;
      if (event.key === "a") return () => picked.set(project().clips.map((clip) => clip.id));
      return null;
    }
    switch (event.key) {
      case " ":
        return toggle;
      case "s":
      case "S":
        return cutHere;
      case "Delete":
      case "Backspace":
        return () => deletePicked(event.shiftKey);
      case "[":
        return () => trimTo("start");
      case "]":
        return () => trimTo("end");
      case "ArrowLeft":
        return slider ? null : () => seek(now - (event.shiftKey ? big : 1));
      case "ArrowRight":
        return slider ? null : () => seek(now + (event.shiftKey ? big : 1));
      case "Home":
        return slider ? null : () => seek(0);
      case "End":
        return slider ? null : () => seek(lengthOf(project()) - 1);
      case "Escape":
        return () => picked.set([]);
      default:
        return null;
    }
  })();
  if (!act) return;
  event.preventDefault();
  act();
}

export function App() {
  const [saving, setSaving] = useState(false);
  const [dropping, setDropping] = useState(false);
  const problem = useStore(trouble, (text) => text);

  useEffect(() => {
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div
      className="app"
      data-dropping={dropping}
      onDragOver={(event) => {
        event.preventDefault();
        if (event.dataTransfer.types.includes("Files")) setDropping(true);
      }}
      onDragLeave={(event) => {
        if (!event.relatedTarget) setDropping(false);
      }}
      onDrop={(event) => {
        setDropping(false);
        if (event.defaultPrevented) return;
        event.preventDefault();
        void addFiles(event.dataTransfer.files).then((list) =>
          list.forEach((asset) => addAsset(asset)),
        );
      }}
    >
      <TopBar onExport={() => setSaving(true)} />
      <Bin />
      <Preview />
      <Inspector />
      <Timeline />
      <ExportDialog open={saving} onClose={() => setSaving(false)} />
      {problem && (
        <p className="trouble" role="alert">
          {problem}
          <button type="button" onClick={() => trouble.set(null)}>
            Close
          </button>
        </p>
      )}
    </div>
  );
}
