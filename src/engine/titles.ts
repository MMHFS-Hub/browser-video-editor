import type { Title } from "../project/types";

type Canvas = OffscreenCanvasRenderingContext2D;

const TAPE = "#f4c430";
const INK = "#1d1c1a";
/** Frames that a title needs to come and to go. */
const IN = 14;
const OUT = 10;

const ease = (t: number) => 1 - (1 - Math.min(1, Math.max(0, t))) ** 3;

/** Urdu and Arabic run from right to left. */
export const rightToLeft = (text: string) => /[\u0590-\u08ff\ufb50-\ufefc]/.test(text);

/** Does the drawing change between these two frames? If not, the last one is used again. */
export function titleStep(title: Title, at: number, length: number) {
  if (title.motion === "none") return -1;
  if (title.motion === "type") return at < 90 || at > length - OUT ? at : -1;
  const words = title.text.split(/\s+/).length;
  return at <= IN + words * 3 || at >= length - OUT ? at : -1;
}

/** Draws a title in the middle of a picture. */
export function drawTitle(
  context: Canvas,
  title: Title,
  width: number,
  height: number,
  at: number,
  length: number,
) {
  context.reset();
  const letters = title.size * Math.min(height, width * 1.1);
  const rtl = rightToLeft(title.text);
  const urdu = rtl ? '"Noto Nastaliq Urdu", ' : "";
  context.font = `${letters}px ${urdu}"${title.font}", sans-serif`;
  context.textBaseline = "alphabetic";
  context.textAlign = "left";
  context.direction = rtl ? "rtl" : "ltr";
  const lines = title.text.split("\n");
  const high = letters * (rtl ? 2.05 : 1.08);
  const leave = title.motion === "none" ? 1 : ease((length - at) / OUT);
  context.globalAlpha = leave;
  const top = height / 2 - (high * lines.length) / 2;
  let passed = 0;

  lines.forEach((line, row) => {
    const shown =
      title.motion === "type"
        ? [...line].slice(0, Math.max(0, Math.floor(at / 1.6) - passed)).join("")
        : line;
    const wide = context.measureText(line).width;
    const x = (width - wide) / 2;
    const y = top + high * row + high * (rtl ? 0.6 : 0.8);
    const words = title.motion === "rise" && !rtl ? line.split(/(\s+)/) : [shown];
    const box = {
      x: x - letters * 0.32,
      y: top + high * row - letters * 0.02,
      w: wide + letters * 0.64,
      h: high,
    };

    if (title.style === "tape" || title.style === "box") {
      const grown = title.motion === "none" ? 1 : ease(at / IN);
      context.save();
      context.beginPath();
      context.rect(rtl ? box.x + box.w * (1 - grown) : box.x, box.y, box.w * grown, box.h);
      context.clip();
      context.fillStyle = title.style === "tape" ? TAPE : title.colour;
      context.fillRect(box.x, box.y, box.w, box.h);
      if (title.style === "tape") ticks(context, box, letters);
      context.restore();
    }

    let left = x;
    words.forEach((word) => {
      const size = context.measureText(word).width;
      const delay = title.motion === "rise" ? passed * 3 : 0;
      const come = title.motion === "none" || title.motion === "type" ? 1 : ease((at - delay) / IN);
      context.save();
      context.globalAlpha = leave * come;
      const lift = title.motion === "rise" ? (1 - come) * letters * 0.45 : 0;
      put(context, title, word, left, y + lift, letters);
      context.restore();
      left += size;
      if (word.trim()) passed += title.motion === "type" ? [...line].length : 1;
    });
  });
}

function put(context: Canvas, title: Title, text: string, x: number, y: number, letters: number) {
  if (title.style === "chalk") {
    // The dashed line of a tailor.
    context.setLineDash([letters * 0.055, letters * 0.035]);
    context.lineWidth = letters * 0.02;
    context.strokeStyle = title.colour;
    context.strokeText(text, x, y);
    return;
  }
  if (title.style === "plain") {
    context.shadowColor = "rgb(0 0 0 / 0.45)";
    context.shadowBlur = letters * 0.22;
    context.shadowOffsetY = letters * 0.02;
  }
  context.fillStyle = title.style === "plain" ? title.colour : INK;
  context.fillText(text, x, y);
}

/** The marks on a measuring tape. */
function ticks(
  context: Canvas,
  box: { x: number; y: number; w: number; h: number },
  letters: number,
) {
  context.fillStyle = INK;
  const step = letters * 0.12;
  for (let i = 0; i * step < box.w; i++) {
    const long = i % 10 === 0 ? 0.16 : i % 5 === 0 ? 0.11 : 0.065;
    context.fillRect(box.x + i * step, box.y, Math.max(1, letters * 0.012), letters * long);
    context.fillRect(
      box.x + i * step,
      box.y + box.h - letters * long,
      Math.max(1, letters * 0.012),
      letters * long,
    );
  }
}
