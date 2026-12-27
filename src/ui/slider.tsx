import { useState } from "react";
import { endStep } from "../app/editor";

type SliderProps = {
  label: string;
  value: number;
  from: number;
  to: number;
  step?: number;
  /** Where a double click goes back to. */
  rest?: number;
  show?: (value: number) => string;
  onChange: (value: number) => void;
  children?: React.ReactNode;
};

/** A slider with a number that can be typed. Double click sets it back. */
export function Slider({
  label,
  value,
  from,
  to,
  step = 0.01,
  rest = 0,
  show = (v) => String(Math.round(v * 100)),
  onChange,
  children,
}: SliderProps) {
  const [text, setText] = useState<string | null>(null);
  const share = (v: number) => ((v - from) / (to - from)) * 100;
  const a = share(rest);
  const b = share(value);
  const unit = Number(show(1)) / 1 || 1;

  const take = () => {
    if (text === null) return;
    const typed = Number(text.replace(",", "."));
    setText(null);
    if (Number.isFinite(typed)) {
      onChange(Math.min(to, Math.max(from, typed / unit)));
      endStep();
    }
  };

  return (
    <div className="slider">
      <label>
        <span>{label}</span>
        <input
          type="range"
          min={from}
          max={to}
          step={step}
          value={value}
          style={
            {
              "--low": `${Math.min(a, b)}%`,
              "--high": `${Math.max(a, b)}%`,
            } as React.CSSProperties
          }
          onChange={(event) => onChange(Number(event.target.value))}
          onPointerUp={endStep}
          onKeyUp={endStep}
          onDoubleClick={() => {
            onChange(rest);
            endStep();
          }}
        />
      </label>
      <input
        className="number"
        inputMode="decimal"
        aria-label={`${label}, number`}
        value={text ?? show(value)}
        onFocus={(event) => event.target.select()}
        onChange={(event) => setText(event.target.value)}
        onBlur={take}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
          if (event.key === "Escape") setText(null);
        }}
      />
      {children}
    </div>
  );
}
