import { useRef } from "react";
import { endStep } from "../app/editor";
import type { Wheel as WheelValue } from "../project/types";

/** Pulls the colour of the dark, middle or bright parts into one direction. */
export function Wheel({
  label,
  value,
  onChange,
}: {
  label: string;
  value: WheelValue;
  onChange: (value: WheelValue) => void;
}) {
  const field = useRef<HTMLDivElement>(null);
  const move = (clientX: number, clientY: number, slow: boolean) => {
    const box = field.current!.getBoundingClientRect();
    let x = ((clientX - box.left) / box.width) * 2 - 1;
    let y = 1 - ((clientY - box.top) / box.height) * 2;
    if (slow) {
      x *= 0.35;
      y *= 0.35;
    }
    const far = Math.max(1, Math.hypot(x, y));
    onChange({ ...value, x: x / far, y: y / far });
  };
  const nudge = (x: number, y: number) => {
    const next = { ...value, x: value.x + x, y: value.y + y };
    const far = Math.max(1, Math.hypot(next.x, next.y));
    onChange({ ...next, x: next.x / far, y: next.y / far });
  };

  return (
    <div className="wheel">
      <div
        ref={field}
        className="wheel-field"
        tabIndex={0}
        role="group"
        aria-label={`${label}: colour. Use the arrow keys, Backspace sets it back.`}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          move(event.clientX, event.clientY, event.shiftKey);
        }}
        onPointerMove={(event) => {
          if (event.currentTarget.hasPointerCapture(event.pointerId)) {
            move(event.clientX, event.clientY, event.shiftKey);
          }
        }}
        onPointerUp={endStep}
        onDoubleClick={() => {
          onChange({ x: 0, y: 0, level: 0 });
          endStep();
        }}
        onKeyDown={(event) => {
          const by = 0.04;
          const step = {
            ArrowLeft: [-by, 0],
            ArrowRight: [by, 0],
            ArrowUp: [0, by],
            ArrowDown: [0, -by],
          }[event.key];
          if (step) nudge(step[0], step[1]);
          else if (event.key === "Backspace") onChange({ x: 0, y: 0, level: 0 });
          else return;
          event.preventDefault();
          event.stopPropagation();
        }}
        onKeyUp={endStep}
      >
        <i style={{ left: `${50 + value.x * 50}%`, top: `${50 - value.y * 50}%` }} />
      </div>
      <input
        type="range"
        min={-1}
        max={1}
        step={0.01}
        value={value.level}
        aria-label={`${label}: brightness`}
        onChange={(event) => onChange({ ...value, level: Number(event.target.value) })}
        onPointerUp={endStep}
        onKeyUp={endStep}
        onDoubleClick={() => {
          onChange({ ...value, level: 0 });
          endStep();
        }}
      />
      <span>{label}</span>
    </div>
  );
}
